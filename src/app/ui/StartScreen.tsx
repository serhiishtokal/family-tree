import { TreeMark } from './TreeMark';
import { ArrowRight, FileUp, FolderOpen, Lock, Plus, Sparkles } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type DragEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { readFile } from '../file/io';
import { createExample } from '../model/example';
import { createTree } from '../model/ops';
import { addTree, hasUnsavedFileChanges, openSession, useApp, type Session } from '../state/store';
import { deleteTreeFromBrowser, listWorkingCopies, type WorkingCopy } from '../storage/local';
import { formatDateTime } from './format';
import { ConfirmDialog, Modal } from './Modal';
import { LANGUAGES, setLanguage, type LanguageCode } from '../i18n';
import { DEFAULT_CHART } from '../state/viewKinds';
import { setView } from '../state/view';
import { home, resume } from '../state/pages';
import { useCloseArchive } from './useCloseArchive';
import { useOpenFlow } from './useOpenFlow';

// Стартовый экран: создать древо, открыть файл (кнопкой или перетаскиванием),
// продолжить работу с древом, копия которого есть в браузере.
export function StartScreen({
  embedded,
  onConsume,
  pending,
}: {
  embedded?: string;
  pending?: string;
  onConsume: () => void;
}) {
  const { t, i18n } = useTranslation();
  const flow = useOpenFlow();
  const session = useApp((s) => s.session);
  const [copies, setCopies] = useState<WorkingCopy[]>([]);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<WorkingCopy | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (session) return;
    let active = true;
    void listWorkingCopies().then(
      (list) => {
        if (active) setCopies(list);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [session]);
  const openEmbedded = useEffectEvent((data: string) => {
    onConsume();
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    void flow.openFile({ name: 'Family.familytree', bytes, handle: null });
  });
  useEffect(() => {
    if (!embedded) return;
    const timer = setTimeout(() => openEmbedded(embedded), 0);
    return () => clearTimeout(timer);
  }, [embedded]);

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !session && !flow.busy && !creating) await flow.openFile(await readFile(file));
  };

  const unsaved = (c: WorkingCopy) => !c.syncedWithFile;

  return (
    <main
      className={dragOver ? 'main drop-target' : 'main'}
      onDragOver={(e) => {
        e.preventDefault();
        if (!session) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <section className="welcome">
        <select
          className="welcome-language"
          aria-label={t('header.language')}
          value={i18n.language}
          onChange={(e) => setLanguage(e.target.value as LanguageCode)}
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
        <TreeMark large />
        <h1>{t('welcome.title')}</h1>
        {session ? (
          <ResumeCard session={session} />
        ) : (
          <>
            {pending ? (
              <div className="welcome-text" role="status">
                <p>{t('nav.reopen', { page: pending })}</p>
                <button type="button" className="link-btn" onClick={home}>
                  {t('nav.home')}
                </button>
              </div>
            ) : (
              <p className="welcome-text">{t('welcome.text')}</p>
            )}
            <div className="actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void flow.pickAndOpen()}
                disabled={flow.busy}
              >
                <FolderOpen size={19} /> {flow.busy ? t('mergeTrees.reading') : t('welcome.open')}
              </button>
              <p className="hint">{t('welcome.dropHint')}</p>
              <div className="welcome-tools">
                <button type="button" className="btn" disabled={flow.busy} onClick={() => setCreating(true)}>
                  <Plus size={17} /> {t('welcome.create')}
                </button>
                <button
                  type="button"
                  disabled={flow.busy}
                  className="btn"
                  onClick={() => document.getElementById('import-file')?.click()}
                >
                  <FileUp size={17} />
                  {t('library.import')}
                </button>
                <input
                  id="import-file"
                  type="file"
                  accept=".ged,.gedcom,.gdz,.zip"
                  disabled={flow.busy}
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) await flow.openFile(await readFile(f));
                  }}
                />
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={flow.busy}
                onClick={() => {
                  setView({ mode: 'tree', chart: DEFAULT_CHART, artDescRoot: undefined });
                  void openSession({
                    tree: createExample(i18n.resolvedLanguage),
                    key: null,
                    example: true,
                    syncedWithFile: false,
                  });
                }}
              >
                <Sparkles size={16} /> {t('welcome.demo')}
              </button>
            </div>
          </>
        )}
      </section>

      {!session && copies.length > 0 && (
        <section className="recent">
          <h2>{t('welcome.recent')}</h2>
          <ul className="recent-list">
            {copies.map((c) => (
              <li key={c.treeId} className="recent-item">
                <div className="recent-info">
                  <div className="recent-name">
                    {c.encrypted && <Lock size={14} className="inline-icon" aria-label={t('welcome.withPassword')} />}
                    {c.name}
                  </div>
                  <div className="muted small">
                    {t('welcome.people', { count: c.peopleCount })} ·{' '}
                    {t('welcome.changed', { date: formatDateTime(c.updatedAt, i18n.language) })}
                    {c.fileName && ` · ${c.fileName}`}
                    {unsaved(c) && <span className="badge-warn"> {t('welcome.notSavedToFile')}</span>}
                  </div>
                </div>
                <div className="recent-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={flow.busy}
                    onClick={() => void flow.continueCopy(c)}
                  >
                    {t('welcome.continue')}
                  </button>
                  <button type="button" className="btn btn-ghost" disabled={flow.busy} onClick={() => setRemoving(c)}>
                    {t('welcome.removeFromBrowser')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ul className="features">
        {(
          [
            ['privateTitle', 'privateText'],
            ['printTitle', 'printText'],
            ['kinshipTitle', 'kinshipText'],
            ['gedcomTitle', 'gedcomText'],
          ] as const
        ).map(([title, text]) => (
          <li key={title} className="feature">
            <h2>{t(`features.${title}`)}</h2>
            <p>{t(`features.${text}`)}</p>
          </li>
        ))}
      </ul>

      {creating && <CreateTreeDialog onClose={() => setCreating(false)} />}
      {removing && (
        <ConfirmDialog
          title={t('welcome.removeConfirmTitle', { name: removing.name })}
          text={
            <>
              <p>{t('welcome.removeConfirmText')}</p>
              {unsaved(removing) && <p className="error-text">{t('welcome.removeConfirmUnsaved')}</p>}
            </>
          }
          confirmLabel={t('common.delete')}
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await deleteTreeFromBrowser(removing.treeId);
            setRemoving(null);
            setCopies((list) => list.filter((c) => c.treeId !== removing.treeId));
          }}
        />
      )}
      {flow.dialogs}
    </main>
  );
}

export function CreateTreeDialog({ onClose, additional = false }: { onClose: () => void; additional?: boolean }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (additional) {
      addTree(createTree(name));
      onClose();
      return;
    }
    await openSession({ tree: createTree(name), key: null, syncedWithFile: false });
  };

  return (
    <Modal title={t('create.title')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{t('create.nameLabel')}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('create.namePlaceholder')}
            autoFocus
            maxLength={120}
          />
        </label>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn-primary">
            {t('create.submit')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ResumeCard({ session }: { session: Session }) {
  const { t } = useTranslation();
  const { requestClose, confirmation } = useCloseArchive(session);
  return (
    <section className="resume">
      <p className="resume-label">{t(session.example ? 'nav.example' : 'nav.current')}</p>
      <h2>{session.history.present.active.name}</h2>
      <p className="welcome-text">{t(hasUnsavedFileChanges(session) ? 'nav.unsaved' : 'nav.open')}</p>
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={resume}>
          {t('nav.resume')} <ArrowRight size={18} />
        </button>
        <button type="button" className="btn btn-ghost" onClick={requestClose} disabled={session.savingToFile}>
          {t(session.example ? 'nav.exit' : 'toolbar.closeTree')}
        </button>
        <p className="hint">{t('nav.switch')}</p>
      </div>
      {confirmation}
    </section>
  );
}
