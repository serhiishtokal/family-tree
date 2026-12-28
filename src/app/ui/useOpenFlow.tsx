import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { readHint } from '../file/crypto';
import { deserializeArchive, type MediaStore } from '../file/format';
import { pickFileToOpen, type OpenedFile } from '../file/io';
import { LoadError } from '../model/validate';
import type { TreeData } from '../model/types';
import { archiveSuffix } from '../../formats/names';
import { treesOf } from '../model/archive';
import { readGedcom } from '../file/gedcom';
import { GedcomError, looksLikeGedcom } from '../gedcom/import';
import { addTree, getState, notify, openSession, showImportReport } from '../state/store';
import { addSnapshot, getFileHandle, getWorkingCopy, type WorkingCopy } from '../storage/local';
import { formatDateTime } from './format';
import { Modal } from './Modal';
import { usePrompt } from './usePrompt';

// Сценарии открытия древа:
//  1) файл с диска → (пароль) → проверка «в браузере есть более новая версия?» → открыть;
//  2) «Продолжить» копию из браузера → (пароль) → открыть.
// Возвращает функции и окна (dialogs), которые нужно отрисовать.

type Decoded = Awaited<ReturnType<typeof deserializeArchive>>;

interface PasswordArgs {
  name: string;
  hint?: string;
  wrong: boolean;
}

interface NewerArgs {
  copy: WorkingCopy;
  fileTree: TreeData;
}

export function useOpenFlow() {
  const { t, i18n } = useTranslation();
  const passwordPrompt = usePrompt<PasswordArgs, string>();
  const newerPrompt = usePrompt<NewerArgs, 'browser' | 'file'>();
  const [busy, setBusy] = useState(false);

  const showLoadError = (e: unknown) => {
    const code = e instanceof LoadError ? e.code : 'unknown';
    notify(`errors.load.${code}`, undefined, 'error');
  };

  /** Расшифровать/разобрать байты, спрашивая пароль сколько нужно. null — отмена */
  async function decode(bytes: Uint8Array, name: string, password?: string): Promise<Decoded | null> {
    let wrong = false;
    for (;;) {
      try {
        return await deserializeArchive(bytes, password);
      } catch (e) {
        if (e instanceof LoadError && (e.code === 'needsPassword' || e.code === 'wrongPassword')) {
          wrong = e.code === 'wrongPassword';
          const answer = await passwordPrompt.ask({ name, hint: readHint(bytes), wrong });
          if (answer === null) return null;
          password = answer;
          continue;
        }
        throw e;
      }
    }
  }

  /** GEDZIP originals are retained byte for byte. */
  async function gedcomToTree(file: OpenedFile) {
    try {
      return await readGedcom(file.bytes, file.name);
    } catch (e) {
      notify(`gedcom.errors.${e instanceof GedcomError ? e.code : 'notGedcom'}`, undefined, 'error');
      return null;
    }
  }

  /** Импорт GEDCOM: новое древо + отчёт */
  async function importGedcomInput(file: OpenedFile): Promise<void> {
    const target = getState().session?.history.present.id;
    const r = await gedcomToTree(file);
    if (!r || target !== getState().session?.history.present.id) return;
    // Связь с исходным файлом не сохраняем: автосохранение не должно перезаписать .ged форматом .familytree
    if (getState().session) addTree(r.tree, r.media);
    else await openSession({ tree: r.tree, media: r.media, key: null, syncedWithFile: false, handle: null });
    showImportReport(r.report);
  }

  const isGedcomFile = (file: OpenedFile) =>
    !archiveSuffix.test(file.name) && (looksLikeGedcom(file.bytes, file.name) || /\.(zip|gdz)$/i.test(file.name));

  /**
   * Прочитать второе древо для объединения (.familytree — с вопросом пароля, или GEDCOM),
   * не открывая его как отдельное древо. null — отмена или ошибка (сообщение уже показано)
   */
  async function loadForMerge(file: OpenedFile): Promise<{ tree: TreeData; media: MediaStore; name: string; trees?: TreeData[] } | null> {
    setBusy(true);
    try {
      if (isGedcomFile(file)) {
        const r = await gedcomToTree(file);
        return r && { tree: r.tree, media: r.media, name: file.name };
      }
      if (!archiveSuffix.test(file.name)) throw new LoadError('notArchive');
      const decoded = await decode(file.bytes, file.name);
      return (
        decoded && { tree: decoded.archive.active, trees: treesOf(decoded.archive), media: decoded.media, name: decoded.archive.active.name }
      );
    } catch (e) {
      showLoadError(e);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function openFile(file: OpenedFile): Promise<void> {
    setBusy(true);
    try {
      if (isGedcomFile(file)) {
        await importGedcomInput(file);
        return;
      }
      if (!archiveSuffix.test(file.name)) throw new LoadError('notArchive');
      const decoded = await decode(file.bytes, file.name);
      if (!decoded) return;

      // Нет ли в браузере более свежей версии этого же древа?
      const copy = await getWorkingCopy(decoded.archive.id);
      if (copy && copy.updatedAt > decoded.archive.updatedAt) {
        const choice = await newerPrompt.ask({ copy, fileTree: decoded.archive.active });
        if (choice === null) return;
        if (choice === 'file') {
          // Более свежую версию из браузера не выбрасываем — кладём в автокопии
          await addSnapshot({
            treeId: copy.treeId,
            at: copy.updatedAt,
            name: copy.name,
            peopleCount: copy.peopleCount,
            encrypted: copy.encrypted,
            bytes: copy.bytes,
          });
        }
        if (choice === 'browser') {
          const fromBrowser = await decode(copy.bytes, copy.name);
          if (!fromBrowser) return;
          await openSession({
            archive: fromBrowser.archive,
            localCopies: true,
            media: fromBrowser.media,
            key: fromBrowser.key ?? decoded.key,
            fileName: file.name,
            handle: null,
            syncedWithFile: false,
            lastFileSaveAt: copy.savedToFileAt,
          });
          return;
        }
      }

      await openSession({
        archive: decoded.archive,
        media: decoded.media,
        key: decoded.key,
        fileName: file.name,
        handle: file.handle,
        syncedWithFile: true,
      });
    } catch (e) {
      showLoadError(e);
    } finally {
      setBusy(false);
    }
  }

  async function pickAndOpen(): Promise<void> {
    const file = await pickFileToOpen();
    if (file) await openFile(file);
  }

  async function continueCopy(copy: WorkingCopy): Promise<void> {
    setBusy(true);
    try {
      const decoded = await decode(copy.bytes, copy.name);
      if (!decoded) return;
      const synced = !!copy.savedToFileAt && copy.savedToFileAt >= copy.updatedAt;
      await openSession({
        archive: decoded.archive,
        localCopies: true,
        media: decoded.media,
        key: decoded.key,
        fileName: copy.fileName,
        handle: (await getFileHandle(copy.treeId)) ?? null,
        syncedWithFile: synced,
        lastFileSaveAt: copy.savedToFileAt,
      });
    } catch (e) {
      showLoadError(e);
    } finally {
      setBusy(false);
    }
  }

  const people = (n: number) => t('welcome.people', { count: n });

  const dialogs = (
    <>
      {passwordPrompt.args && <PasswordPromptDialog args={passwordPrompt.args} onDone={passwordPrompt.finish} />}
      {newerPrompt.args && (
        <Modal
          title={t('newer.title')}
          onClose={() => newerPrompt.finish(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => newerPrompt.finish('file')}>
                {t('newer.useFile')}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => newerPrompt.finish('browser')} data-autofocus>
                {t('newer.useBrowser')}
              </button>
            </>
          }
        >
          <p>
            {t('newer.text', {
              browserDate: formatDateTime(newerPrompt.args.copy.updatedAt, i18n.language),
              browserPeople: people(newerPrompt.args.copy.peopleCount),
              fileDate: formatDateTime(newerPrompt.args.fileTree.updatedAt, i18n.language),
              filePeople: people(Object.keys(newerPrompt.args.fileTree.people).length),
            })}
          </p>
        </Modal>
      )}
    </>
  );

  return { importGedcomInput, openFile, pickAndOpen, continueCopy, loadForMerge, busy, dialogs };
}

function PasswordPromptDialog({ args, onDone }: { args: PasswordArgs; onDone: (p: string | null) => void }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password) onDone(password);
  };

  return (
    <Modal title={t('unlock.title')} onClose={() => onDone(null)}>
      <form onSubmit={submit} className="form">
        <p className="muted">{t('unlock.file', { name: args.name })}</p>
        {args.hint && <p>{t('unlock.hint', { hint: args.hint })}</p>}
        <label className="field">
          <span>{t('password.password')}</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" />
        </label>
        {args.wrong && <p className="error-text">{t('unlock.wrong')}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={() => onDone(null)}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!password}>
            {t('unlock.open')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
