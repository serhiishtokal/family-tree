import { useSyncExternalStore } from 'react';
import { destination, focusNext, newNavigation, travel, visit, type Direction, type Navigation } from './navigation';
import { fitsProfileBesideChart, getView, setView } from './view';
import { getHighlight, setHighlight } from './ui';
import { deriveKey, type EncryptionKey } from '../file/crypto';
import { serializeArchive } from '../file/format';
import { activateTree, newArchive, treesOf, type FamilyArchive, type MediaStore } from '../model/archive';
import { asHtml } from '../file/standalone';
import { download } from '../file/io';
import type { ImportReport } from '../gedcom/import';
import { fileNameFor, hasWritePermission, saveAs, writeToHandle } from '../file/io';
import { OpError } from '../model/ops';
import type { TreeData } from '../model/types';
import { addSnapshot, isStorageAvailable, markSavedToFile, requestPersistence, saveFileHandle, saveWorkingCopy } from '../storage/local';
import { initHistory, pushHistory, redoHistory, undoHistory, type History } from './history';

export type PersonTab = 'main' | 'relatives' | 'photos' | 'life' | 'records';
export interface Session {
  tab: PersonTab;
  saveError: boolean;
  autosave: boolean;
  localCopies: boolean;
  history: History<FamilyArchive>;
  navigation: Navigation;
  /** Ключ шифрования, если на файле пароль */
  key: EncryptionKey | null;
  /** Счётчик изменений — растёт при каждом изменении (включая отмену) */
  revision: number;
  /** Какое изменение записано в файл. -1 — в файл ещё не сохраняли */
  fileRevision: number;
  fileName?: string;
  handle: FileSystemFileHandle | null;
  /** Есть ли сейчас право писать в файл без вопроса пользователю */
  handleWritable: boolean;
  savingToFile: boolean;
  lastFileSaveAt?: string;
  /** Когда появились несохранённые в файл изменения (для напоминания) */
  unsavedSince?: number;
  /** Выбранный человек (открыта его карточка) */
  selectedId?: string;
  /** Вокруг кого строится схема */
  focusId?: string;
  /**
   * Байты фотографий по id. Только добавляются (не удаляются), чтобы отмена удаления
   * фото работала; при сохранении в файл попадают лишь те, на которые есть ссылки.
   */
  media: MediaStore;
}

export interface Notice {
  id: number;
  kind: 'info' | 'error';
  /** Ключ перевода и параметры */
  key: string;
  params?: Record<string, string | number>;
}

export interface AppState {
  session: Session | null;
  notice: Notice | null;
  /** Хранилище браузера недоступно — копии не сохраняются */
  storageBroken: boolean;
  /** Отчёт о последнем импорте GEDCOM (показывается окном) */
  importReport: (ImportReport & { photosFailed: number }) | null;
}

let state: AppState = { session: null, notice: null, storageBroken: false, importReport: null };

export function showImportReport(report: AppState['importReport']): void {
  setState({ importReport: report });
}
const listeners = new Set<() => void>();

export const getState = () => state;

function setState(next: Partial<AppState>): void {
  const prevSession = state.session;
  state = { ...state, ...next };
  listeners.forEach((l) => l());
  const s = state.session;
  if (s && prevSession && s.revision !== prevSession.revision && s.history.present.id === prevSession.history.present.id) {
    scheduleAutosave();
  }
}

function setSession(update: Partial<Session>): void {
  if (state.session) setState({ session: { ...state.session, ...update } });
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Подписка компонента на часть состояния */
export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

// ─── Уведомления ────────────────────────────────────────────────────────────

let noticeId = 0;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export function notify(key: string, params?: Notice['params'], kind: Notice['kind'] = 'info'): void {
  clearTimeout(noticeTimer);
  setState({ notice: { id: ++noticeId, kind, key, params } });
  noticeTimer = setTimeout(() => setState({ notice: null }), kind === 'error' ? 7000 : 4000);
}

export function dismissNotice(): void {
  setState({ notice: null });
}

// ─── Открытие и закрытие ────────────────────────────────────────────────────

export type OpenParams = ({ tree: TreeData } | { archive: FamilyArchive }) & {
  localCopies?: boolean;
  media?: MediaStore;
  key: EncryptionKey | null;
  fileName?: string;
  handle?: FileSystemFileHandle | null;
  /** true — содержимое совпадает с файлом на диске (только что открыли файл) */
  syncedWithFile: boolean;
  lastFileSaveAt?: string;
};

export async function openSession(p: OpenParams): Promise<void> {
  const archive = 'archive' in p ? p.archive : newArchive(p.tree);
  const handle = p.handle ?? null;
  const handleWritable = handle ? await hasWritePermission(handle) : false;
  setState({
    session: {
      history: initHistory(archive),
      navigation: newNavigation(),
      tab: 'main',
      saveError: false,
      autosave: false,
      localCopies: p.localCopies ?? false,
      key: p.key,
      revision: 0,
      fileRevision: p.syncedWithFile ? 0 : -1,
      fileName: p.fileName,
      handle,
      handleWritable,
      savingToFile: false,
      lastFileSaveAt: p.lastFileSaveAt,
      unsavedSince: p.syncedWithFile ? undefined : Date.now(),
      // Карточку сразу не открываем — сначала человек видит древо целиком
      selectedId: undefined,
      focusId: archive.active.rootPersonId,
      media: p.media ?? {},
    },
  });
  lastSnapshotAt = 0;
  if (handle && p.localCopies) void saveFileHandle(state.session!.history.present.id, handle);
  // Сразу сохраняем копию в браузер (и автокопию «как было при открытии»)
  await persistToBrowser();
}

export function closeSession(): void {
  clearTimeout(browserTimer);
  clearTimeout(fileTimer);
  setState({ importReport: null });
  setState({ session: null });
}

// ─── Изменения, отмена, выбор ───────────────────────────────────────────────

/**
 * Применить изменение к древу. Ошибки правил (OpError) показываются уведомлением.
 * coalesceKey — склеивать быстрые изменения одного поля в один шаг отмены.
 */
export function apply(change: (tree: TreeData) => TreeData, coalesceKey?: string): boolean {
  const s = state.session;
  if (!s) return false;
  let next: TreeData;
  try {
    next = change(s.history.present.active);
  } catch (e) {
    if (e instanceof OpError) {
      notify(`errors.op.${e.code}`, undefined, 'error');
      return false;
    }
    throw e;
  }
  if (next === s.history.present.active) return true;
  next = { ...next, updatedAt: new Date().toISOString() };
  return applyArchive({ ...s.history.present, active: next }, coalesceKey);
}

export function applyArchive(archive: FamilyArchive, coalesceKey?: string) {
  const s = state.session;
  if (!s) return false;
  const next = archive.active;
  setSession({
    history: pushHistory(s.history, { ...archive, updatedAt: new Date().toISOString() }, coalesceKey),
    revision: s.revision + 1,
    unsavedSince: s.unsavedSince ?? Date.now(),
    ...validIds(s, next),
  });
  return true;
}

/** Если выбранный человек или центр схемы удалён — переключаемся на главного человека */
function validIds(s: Session, tree: TreeData): Pick<Session, 'selectedId' | 'focusId' | 'navigation'> {
  if (tree.id !== s.history.present.active.id) return { selectedId: undefined, focusId: tree.rootPersonId, navigation: newNavigation() };
  const ok = (id?: string) => (id && tree.people[id] ? id : undefined);
  const fallback = ok(tree.rootPersonId) ?? Object.keys(tree.people)[0];
  return { navigation: s.navigation, selectedId: ok(s.selectedId) ?? (s.selectedId ? fallback : undefined), focusId: ok(s.focusId) ?? fallback };
}

function moveHistory(move: (h: History<FamilyArchive>) => History<FamilyArchive>): void {
  const s = state.session;
  if (!s) return;
  const h = move(s.history);
  if (h === s.history) return;
  const present = { ...h.present, updatedAt: new Date().toISOString() };
  setSession({
    history: { ...h, present },
    revision: s.revision + 1,
    unsavedSince: s.unsavedSince ?? Date.now(),
    ...validIds(s, present.active),
  });
}

export const undo = () => moveHistory(undoHistory);
export const redo = () => moveHistory(redoHistory);

export function select(id: string | undefined, tab: PersonTab = 'main'): void {
  setSession({ selectedId: id, tab });
}

export function switchTree(tree: TreeData) {
  const s = state.session;
  if (!s) return;
  const h = s.history;
  setSession({
    history: { ...h, present: activateTree(h.present, tree), lastKey: undefined },
    navigation: newNavigation(),
    tab: 'main',
    selectedId: undefined,
    focusId: tree.rootPersonId,
  });
}

export function addTree(tree: TreeData, media: MediaStore = {}) {
  const s = state.session;
  if (!s) return;
  if (treesOf(s.history.present).some((t) => t.id === tree.id)) throw new Error('Duplicate tree ID');
  addMedia(media);
  applyArchive(activateTree(s.history.present, tree));
}

export async function enableRecovery() {
  const s = state.session;
  if (!s) return;
  setSession({ localCopies: true });
  void requestPersistence();
  await persistToBrowser();
  if (s.handle) void saveFileHandle(s.history.present.id, s.handle);
}

/** Добавить байты фото (сама ссылка на фото добавляется в древо через apply) */
export function addMedia(items: MediaStore): void {
  const s = state.session;
  if (s) setSession({ media: { ...s.media, ...items } });
}

function currentVisit(s: Session) {
  const id = s.focusId;
  if (!id) return;
  const stop = visit(s.navigation, id, s.selectedId === id ? s.tab : undefined, getView());
  const highlight = getHighlight();
  if (highlight) stop.path = { highlight, revision: s.revision };
  return stop;
}

export function setFocus(id: string): void {
  const s = state.session;
  if (!s?.history.present.active.people[id]) return;
  const current = currentVisit(s);
  const selectedId = fitsProfileBesideChart() ? id : undefined;
  if (!current || current.id === id) {
    setSession({ focusId: id, selectedId });
    return;
  }
  setHighlight(null);
  setSession({ focusId: id, selectedId, tab: 'main', navigation: focusNext(s.navigation, current) });
}

export function navigateFocus(direction: Direction) {
  const s = state.session;
  if (!s) return;
  const target = destination(s.navigation, direction, s.history.present.active, s.focusId);
  const current = currentVisit(s);
  if (!target || !current) return;
  const navigation = travel(s.navigation, direction, current, target);
  // A path label and its relationships can be stale after an edit.
  setHighlight(target.path?.revision === s.revision ? target.path.highlight : null);
  setView({ ...target.layout, mode: 'tree' });
  setSession({
    navigation,
    focusId: target.id,
    selectedId: target.profile && fitsProfileBesideChart() ? target.id : undefined,
    tab: target.profile ?? 'main',
  });
}

// ─── Пароль ─────────────────────────────────────────────────────────────────

export async function setPassword(password: string, hint?: string): Promise<void> {
  const id = state.session?.history.present.id;
  const key = await deriveKey(password, { hint });
  const s = state.session;
  if (!s || s.history.present.id !== id) return;
  // Файл на диске теперь устарел (он без пароля или со старым) — нужно пересохранить
  setSession({ key, revision: s.revision + 1, unsavedSince: s.unsavedSince ?? Date.now() });
}

export function removePassword(): void {
  const s = state.session;
  if (!s) return;
  setSession({ key: null, revision: s.revision + 1, unsavedSince: s.unsavedSince ?? Date.now() });
}

// ─── Сохранение ─────────────────────────────────────────────────────────────

const BROWSER_DELAY = 700;

const SNAPSHOT_EVERY = 5 * 60 * 1000;

let fileTimer: ReturnType<typeof setTimeout> | undefined;
let browserTimer: ReturnType<typeof setTimeout> | undefined;

let lastSnapshotAt = 0;
// Очереди, чтобы записи не накладывались друг на друга
let browserQueue: Promise<void> = Promise.resolve();

function scheduleAutosave(): void {
  clearTimeout(browserTimer);
  if (state.session?.localCopies) browserTimer = setTimeout(() => void persistToBrowser(), BROWSER_DELAY);
  clearTimeout(fileTimer);
  if (state.session?.autosave && state.session.handleWritable) fileTimer = setTimeout(() => void save(false, true), 1500);
}

function persistToBrowser(): Promise<void> {
  browserQueue = browserQueue.then(async () => {
    const s = state.session;
    if (!s?.localCopies) return;
    if (!(await isStorageAvailable())) {
      if (!state.storageBroken) setState({ storageBroken: true });
      return;
    }
    const doc = s.history.present;
    const tree = doc.active;
    try {
      const bytes = await serializeArchive(doc, s.key, s.media);
      const peopleCount = Object.keys(tree.people).length;
      await saveWorkingCopy({
        treeId: doc.id,
        name: tree.name,
        updatedAt: doc.updatedAt,
        savedToFileAt: s.lastFileSaveAt,
        fileName: s.fileName,
        encrypted: !!s.key,
        peopleCount,
        bytes,
      });
      if (Date.now() - lastSnapshotAt > SNAPSHOT_EVERY) {
        lastSnapshotAt = Date.now();
        await addSnapshot({
          treeId: doc.id,
          at: new Date().toISOString(),
          name: tree.name,
          peopleCount,
          encrypted: !!s.key,
          bytes,
        });
      }
    } catch {
      if (!state.storageBroken) setState({ storageBroken: true });
    }
  });
  return browserQueue;
}

function afterFileSaved(revision: number, fileName: string, handle: FileSystemFileHandle | null): void {
  const s = state.session;
  if (!s) return;
  const at = new Date().toISOString();
  const upToDate = s.revision === revision;
  setSession({
    fileRevision: revision,
    fileName,
    handle,
    handleWritable: !!handle,
    lastFileSaveAt: at,
    unsavedSince: upToDate ? undefined : s.unsavedSince,
  });
  if (s.localCopies) void markSavedToFile(s.history.present.id, at, fileName);
}

// Serialize the revision captured at the click. Edits made during the write stay dirty.
async function save(asNew: boolean, automatic = false) {
  const s = state.session;
  if (!s || s.savingToFile || (automatic && !s.autosave)) return;
  const doc = s.history.present;
  setSession({ savingToFile: true, saveError: false, history: { ...s.history, lastKey: undefined } });
  try {
    const serialize = () => serializeArchive(doc, s.key, s.media);
    let result;
    if (!asNew && s.handle && (await hasWritePermission(s.handle, !automatic))) {
      await writeToHandle(s.handle, await serialize());
      result = { handle: s.handle, name: s.handle.name };
    } else {
      if (automatic) throw new Error('Permission required');
      result = await saveAs(serialize, s.fileName ?? fileNameFor(doc.active.name));
    }
    if (!result || state.session?.history.present.id !== doc.id) return;
    afterFileSaved(s.revision, result.name, result.handle);
    if (s.localCopies) void saveFileHandle(doc.id, result.handle);
    notify(result.handle ? 'save.saved' : 'save.downloaded', { name: result.name });
  } catch {
    setSession({ saveError: true, autosave: false });
    notify('save.autosaveFailed', undefined, 'error');
  } finally {
    if (state.session?.history.present.id === doc.id) {
      setSession({ savingToFile: false });
      if (state.session?.autosave && state.session.revision !== s.revision) scheduleAutosave();
    }
  }
}

export function toggleAutosave() {
  const s = state.session;
  if (!s?.handle) return;
  setSession({ autosave: !s.autosave });
  if (!s.autosave) void save(false);
}

export const saveNow = () => save(false);
export const saveAsNew = () => save(true);

export async function saveStandalone() {
  const s = state.session;
  if (!s) return;
  try {
    const bytes = await serializeArchive(s.history.present, s.key, s.media);
    download(await asHtml(bytes), fileNameFor(s.history.present.active.name).replace(/\.familytree$/, '.html'), 'text/html');
  } catch {
    notify('save.autosaveFailed', undefined, 'error');
  }
}

/** Принудительно дописать всё в браузер (перед закрытием древа) */
export async function flush(): Promise<void> {
  clearTimeout(browserTimer);
  await persistToBrowser();
}

export function hasUnsavedFileChanges(s: Session | null = state.session): boolean {
  return !!s && s.fileRevision !== s.revision;
}
