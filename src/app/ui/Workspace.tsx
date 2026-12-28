import { shortcutKey } from '../lib/keyboard';
import {
  ArrowLeft,
  ArrowRight,
  Library,
  Images,
  Files,
  FileCode,
  FolderTree,
  FileUp,
  Home,
  UserPlus,
  BookOpenText,
  CalendarDays,
  ChartColumn,
  ChartGantt,
  CircleCheck,
  Combine,
  CircleExclamationPoint,
  Ellipsis,
  FileDown,
  FilePlus,
  HardDrive,
  Keyboard,
  Link2,
  List,
  LoaderCircle,
  Lock,
  LogOut,
  Network,
  Printer,
  Redo2,
  RotateCcwClock,
  Save,
  Undo2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supportsFileAccess } from '../file/io';
import { renameTree } from '../model/ops';
import {
  apply,
  closeSession,
  flush,
  getState,
  hasUnsavedFileChanges,
  redo,
  saveStandalone,
  toggleAutosave,
  enableRecovery,
  switchTree,
  setFocus,
  navigateFocus,
  saveAsNew,
  saveNow,
  undo,
  useApp,
  type Session,
} from '../state/store';
import { openHelp, setHighlight } from '../state/ui';
import { setView, useView, VIEW_MODES, type ViewMode } from '../state/view';
import { CalendarView, TodayBanner } from './calendar/CalendarView';
import { ExportGedcomDialog, ImportReportDialog } from './GedcomDialogs';
import { IssuesButton, IssuesDialog } from './IssuesView';
import { KinshipDialog } from './KinshipDialog';
import { ConfirmDialog } from './Modal';
import { CoachHint, FirstPersonDialog } from './Onboarding';
import { PasswordDialog } from './PasswordDialog';
import { treesOf } from '../model/archive';
import { destination } from '../state/navigation';
import { useNameOf } from './format';
import { readFile } from '../file/io';
import { CreateTreeDialog } from './StartScreen';
import { MediaView, SourcesView } from './ArchiveViews';
import { useOpenFlow } from './useOpenFlow';
import { addEmptyPerson, PeopleList } from './PeopleList';
import { PersonEditor } from './PersonEditor';
import { PrintDialog } from './print/PrintDialog';
import { SnapshotsDialog } from './SnapshotsDialog';
import { StatsDialog } from './StatsDialog';
import { MergeTreesDialog } from './MergeTreesDialog';
import { BookDialog } from './book/BookDialog';
import { TopBar } from './TopBar';
import { TimelineView } from './timeline/TimelineView';
import { TreeChart } from './tree/TreeChart';
import { TreeToolbar } from './tree/TreeToolbar';

/** Через сколько минут без сохранения в файл показывать напоминание */
const REMIND_AFTER_MIN = 15;

type DialogName =
  | 'password'
  | 'snapshots'
  | 'close'
  | 'discard'
  | 'issues'
  | 'kinship'
  | 'gedcom'
  | 'print'
  | 'first'
  | 'stats'
  | 'book'
  | 'mergeTrees'
  | 'new'
  | 'recovery'
  | null;

const MODE_ICON: Record<ViewMode, typeof Network> = {
  tree: Network,
  list: List,
  calendar: CalendarDays,
  timeline: ChartGantt,
  sources: Library,
  media: Images,
  reports: Files,
};
const ICON = { size: 18, strokeWidth: 1.75 } as const;

function FocusControls({ session }: { session: Session }) {
  const { t } = useTranslation();
  const nameOf = useNameOf();
  const tree = session.history.present.active;
  return (['back', 'forward'] as const).map((direction) => {
    const stop = destination(session.navigation, direction, tree, session.focusId);
    const label = t(direction === 'back' ? 'tree.goBack' : 'tree.goForward');
    const Icon = direction === 'back' ? ArrowLeft : ArrowRight;
    return (
      <button
        key={direction}
        type="button"
        className="icon-btn"
        disabled={!stop}
        aria-label={label}
        title={stop ? label + ' · ' + nameOf(tree.people[stop.id]) : label}
        onClick={() => navigateFocus(direction)}
      >
        <Icon size={18} />
      </button>
    );
  });
}

export function Workspace() {
  const { t } = useTranslation();
  const session = useApp((s) => s.session)!;
  const storageBroken = useApp((s) => s.storageBroken);
  const tree = session.history.present.active;
  const flow = useOpenFlow();
  const trees = treesOf(session.history.present);
  const title = (m: ViewMode) =>
    m === 'list' ? t('people.title') : t((['media', 'reports', 'sources'].includes(m) ? 'library.' : 'view.') + m);
  const count = Object.keys(tree.people).length;
  const home = () => {
    setFocus(tree.rootPersonId ?? Object.keys(tree.people)[0]);
    setView({ mode: 'tree', chart: 'family' });
  };
  const view = useView();
  const hasPeople = count > 0;
  // Новое пустое древо — сразу спрашиваем «С кого начнём?»
  const [dialog, setDialog] = useState<DialogName>(() => (hasPeople ? null : 'first'));
  const [menuOpen, setMenuOpen] = useState(false);
  const now = useNow(30_000);

  // Горячие клавиши. В полях ввода Ctrl+Z оставляем браузеру (отмена набора текста)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) {
        if ((e.ctrlKey || e.metaKey) && ['s', 'p'].includes(shortcutKey(e))) e.preventDefault();
        return;
      }
      const inField = e.target instanceof Element && !!e.target.closest('input, textarea, select');
      if (e.key === '/' && !inField) {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('.tree-toolbar input[type=search],.people-panel .search,.collection-search')?.focus();
        return;
      }
      if (e.key === '?' && !inField && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        openHelp();
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = shortcutKey(e);
      // Commit drafts before capturing the revision to save or print.
      if ((key === 's' || key === 'p') && inField && e.target instanceof HTMLElement) e.target.blur();
      if (key === 's') {
        e.preventDefault();
        void (e.shiftKey ? saveAsNew() : saveNow());
      } else if (key === 'p') {
        // Печать браузера напечатала бы интерфейс — открываем своё окно печати
        e.preventDefault();
        setView({ mode: 'tree' });
        setDialog('print');
      } else if (!inField && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (!inField && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Подсветка пути относится к открытому древу — при закрытии сбрасываем
  useEffect(() => () => setHighlight(null), [tree.id]);

  // Предупреждение при закрытии вкладки, если файл отстаёт от изменений
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedFileChanges()) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const autosaving = session.autosave && !!session.handle && session.handleWritable;
  const unsavedMinutes = session.unsavedSince ? Math.floor((now - session.unsavedSince) / 60_000) : 0;
  const showReminder =
    session.localCopies && !storageBroken && !autosaving && hasUnsavedFileChanges(session) && unsavedMinutes >= REMIND_AFTER_MIN;

  const close = async () => {
    const pending = getState().session;
    if (!pending || pending.savingToFile || pending.token !== session.token) return;
    if (dialog !== 'discard') {
      const saved = await flush();
      const active = getState().session;
      if (!active || active.token !== pending.token || active.savingToFile) return;
      if (active.revision !== pending.revision) {
        setDialog('close');
        return;
      }
      if (!saved && hasUnsavedFileChanges(active)) {
        setDialog('discard');
        return;
      }
    }
    closeSession();
  };

  const actionButton =
    (menu: boolean) =>
    (Icon: typeof Save, label: string, fn: () => void, opts: { disabled?: boolean; danger?: boolean } = {}) => (
      <button
        type="button"
        role={menu ? 'menuitem' : undefined}
        className={opts.danger ? 'menu-item menu-item-danger' : 'menu-item'}
        disabled={opts.disabled}
        onClick={() => {
          setMenuOpen(false);
          fn();
        }}
      >
        <Icon size={16} strokeWidth={1.75} /> {label}
      </button>
    );

  const menuItem = actionButton(true);
  const report = actionButton(false);

  return (
    <div className="workspace-root">
      <TopBar compact>
        <div className="toolbar">
          <label className="tree-selector" title={t('library.trees')}>
            <FolderTree size={19} />
            <select
              aria-label={t('library.trees')}
              value={tree.id}
              onChange={(e) => {
                if (e.target.value === 'new') setDialog('new');
                else switchTree(trees.find((item) => item.id === e.target.value)!);
              }}
            >
              {trees.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
              <option value="new">+ {t('library.new')}</option>
            </select>
          </label>
          <div className="identity">
            <input
              className="tree-name"
              value={tree.name}
              aria-label={t('toolbar.treeName')}
              onChange={(e) => apply((tr) => renameTree(tr, e.target.value), 'treeName')}
              onBlur={(e) => {
                if (!e.target.value.trim()) apply((tr) => renameTree(tr, 'Family'));
              }}
            />
            <small>
              {t('welcome.people', { count })} · {t('gedcom.reportFamilies', { count: Object.keys(tree.families).length })}
            </small>
          </div>
          <SaveStatus session={session} />
          <div className="toolbar-buttons">
            <button
              type="button"
              className="icon-btn"
              onClick={undo}
              disabled={!session.history.past.length}
              title={t('toolbar.undo')}
              aria-label={t('toolbar.undo')}
            >
              <Undo2 {...ICON} />
            </button>
            <button
              type="button"
              className="icon-btn redo-btn"
              onClick={redo}
              disabled={!session.history.future.length}
              title={t('toolbar.redo')}
              aria-label={t('toolbar.redo')}
            >
              <Redo2 {...ICON} />
            </button>
            <button
              type="button"
              className="btn btn-primary btn-icon"
              disabled={session.savingToFile}
              aria-label={t('toolbar.save')}
              onClick={() => void saveNow()}
              title={t('toolbar.saveHint')}
            >
              <Save size={16} strokeWidth={2} />
              <span className="btn-label">{t('toolbar.save')}</span>
            </button>
            <div className="menu">
              <button
                type="button"
                className="icon-btn"
                aria-expanded={menuOpen}
                aria-label={t('toolbar.menu')}
                title={t('toolbar.menu')}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <Ellipsis {...ICON} />
              </button>
              {menuOpen && (
                <>
                  <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
                  <div className="menu-list" role="menu">
                    {menuItem(FolderTree, t('library.new'), () => setDialog('new'))}
                    {menuItem(FileUp, t('library.import'), () => document.getElementById('add-ged')?.click())}
                    {menuItem(FileCode, t('library.standalone'), () => void saveStandalone())}
                    {session.handle && menuItem(Save, t(session.autosave ? 'library.pause' : 'library.autosave'), toggleAutosave)}
                    {menuItem(FilePlus, t('toolbar.saveAs'), () => void saveAsNew())}
                    {menuItem(
                      Printer,
                      t('toolbar.print'),
                      () => {
                        setView({ mode: 'tree' });
                        setDialog('print');
                      },
                      { disabled: !hasPeople },
                    )}
                    {menuItem(FileDown, t('toolbar.exportGedcom'), () => setDialog('gedcom'))}
                    {menuItem(Combine, t('mergeTrees.menu'), () => setDialog('mergeTrees'))}
                    {menuItem(BookOpenText, t('book.menu'), () => setDialog('book'), { disabled: !hasPeople })}
                    {menuItem(ChartColumn, t('stats.title'), () => setDialog('stats'), { disabled: !hasPeople })}
                    <hr />
                    {menuItem(Lock, session.key ? t('toolbar.passwordOn') : t('toolbar.password'), () => setDialog('password'))}
                    {menuItem(RotateCcwClock, session.localCopies ? t('toolbar.snapshots') : t('library.recovery'), () =>
                      setDialog(session.localCopies ? 'snapshots' : 'recovery'),
                    )}
                    {menuItem(Keyboard, t('help.title'), openHelp)}
                    <hr />
                    {menuItem(LogOut, t('toolbar.closeTree'), () => (hasUnsavedFileChanges() ? setDialog('close') : void close()))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </TopBar>

      <input
        hidden
        type="file"
        id="add-ged"
        accept=".ged,.gedcom,.gdz,.zip"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) await flow.importGedcomInput(await readFile(file), session.token);
        }}
      />
      {storageBroken && <div className="banner banner-warn">{t('banner.storageBroken')}</div>}
      {showReminder && (
        <div className="banner banner-warn">
          <span>
            {t('banner.reminder', { minutes: unsavedMinutes })}
            {!supportsFileAccess() && ` ${t('banner.downloadNote')}`}
          </span>
          <button type="button" className="btn btn-primary" onClick={() => void saveNow()}>
            {t('banner.saveNow')}
          </button>
        </div>
      )}

      {hasPeople && <TodayBanner />}

      <div className="view-bar">
        <div className="segmented" role="tablist" aria-label={t('view.label')}>
          {VIEW_MODES.map((m) => {
            const Icon = MODE_ICON[m];
            return (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={view.mode === m}
                className={view.mode === m ? 'active' : ''}
                onClick={() => setView({ mode: m })}
                title={title(m)}
                aria-label={title(m)}
              >
                <Icon size={16} strokeWidth={1.75} />
                <span className="seg-label">{title(m)}</span>
              </button>
            );
          })}
        </div>
        <div className="navigation-tools">
          {hasPeople && <FocusControls session={session} />}
          {hasPeople && (
            <button className="icon-btn" title={t('library.home')} aria-label={t('library.home')} onClick={home}>
              <Home size={17} />
            </button>
          )}
          <button
            className="icon-btn"
            title={t('people.add')}
            aria-label={t('people.add')}
            onClick={() => {
              setView({ mode: 'list' });
              addEmptyPerson();
            }}
          >
            <UserPlus size={18} />
          </button>
        </div>
        <div className="view-bar-end">
          {hasPeople && (
            <button type="button" className="btn btn-small btn-ghost" onClick={() => setDialog('kinship')} title={t('kin.title')}>
              <Link2 size={16} strokeWidth={1.75} />
              <span className="seg-label">{t('kin.button')}</span>
            </button>
          )}
          <IssuesButton onClick={() => setDialog('issues')} />
        </div>
      </div>

      {view.mode === 'tree' && hasPeople && <TreeToolbar />}
      {view.mode === 'sources' ? (
        <SourcesView key={tree.id} />
      ) : view.mode === 'media' ? (
        <MediaView key={tree.id} />
      ) : view.mode === 'reports' ? (
        <section className="collection">
          <h2>{t('library.reports')}</h2>
          <div className="report-grid">
            {report(ChartColumn, t('stats.title'), () => setDialog('stats'))}
            {report(BookOpenText, t('book.title'), () => setDialog('book'), { disabled: !hasPeople })}
            {report(
              Printer,
              t('print.title'),
              () => {
                setView({ mode: 'tree' });
                setDialog('print');
              },
              { disabled: !hasPeople },
            )}
            {report(Link2, t('kin.title'), () => setDialog('kinship'), { disabled: !hasPeople })}
            {report(CircleCheck, t('checks.title'), () => setDialog('issues'))}
            {report(Combine, t('mergeTrees.title'), () => setDialog('mergeTrees'))}
          </div>
        </section>
      ) : view.mode === 'list' ? (
        <div className={session.selectedId ? 'workspace has-selection' : 'workspace'}>
          <PeopleList key={tree.id} />
          <PersonEditor key={session.selectedId} />
        </div>
      ) : !hasPeople ? (
        <div className="workspace-empty">
          <div className="empty empty-card">
            <h2>{t('onboarding.emptyTitle')}</h2>
            <p className="muted">{t('people.emptyHint')}</p>
            <button type="button" className="btn btn-primary btn-large" onClick={() => setDialog('first')}>
              {t('onboarding.start')}
            </button>
          </div>
        </div>
      ) : (
        <div className={session.selectedId ? 'workspace tree-mode has-selection' : 'workspace tree-mode'}>
          <div className="chart-area">
            {view.mode === 'calendar' ? (
              <CalendarView />
            ) : view.mode === 'timeline' ? (
              <TimelineView />
            ) : (
              <>
                <TreeChart key={tree.id} />
                <CoachHint />
              </>
            )}
          </div>
          {session.selectedId && <PersonEditor key={session.selectedId} />}
        </div>
      )}

      {dialog === 'new' && (
        <CreateTreeDialog
          additional
          onClose={() => {
            setDialog(null);
            setView({ mode: 'tree' });
          }}
        />
      )}
      {dialog === 'recovery' && (
        <ConfirmDialog
          title={t('library.recovery')}
          text={t('library.recoveryInfo')}
          confirmLabel={t('library.enable')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            setDialog((await enableRecovery()) ? 'snapshots' : null);
          }}
        />
      )}
      {dialog === 'first' && <FirstPersonDialog onClose={() => setDialog(null)} />}
      {dialog === 'password' && <PasswordDialog onClose={() => setDialog(null)} />}
      {dialog === 'snapshots' && <SnapshotsDialog onClose={() => setDialog(null)} />}
      {dialog === 'issues' && <IssuesDialog onClose={() => setDialog(null)} />}
      {dialog === 'stats' && <StatsDialog onClose={() => setDialog(null)} />}
      {dialog === 'book' && hasPeople && <BookDialog onClose={() => setDialog(null)} />}
      {dialog === 'mergeTrees' && <MergeTreesDialog onClose={() => setDialog(null)} />}
      {dialog === 'gedcom' && <ExportGedcomDialog onClose={() => setDialog(null)} />}
      {dialog === 'print' && hasPeople && <PrintDialog onClose={() => setDialog(null)} />}
      <ImportReportDialog />
      {dialog === 'kinship' && (
        <KinshipDialog
          initialA={tree.rootPersonId}
          initialB={
            session.selectedId && session.selectedId !== tree.rootPersonId
              ? session.selectedId
              : session.focusId !== tree.rootPersonId
                ? session.focusId
                : undefined
          }
          onClose={() => setDialog(null)}
        />
      )}
      {(dialog === 'close' || dialog === 'discard') && (
        <ConfirmDialog
          key={dialog}
          title={t('close.title')}
          text={t(dialog === 'discard' ? 'close.failed' : session.localCopies ? 'close.unsaved' : 'library.temporary')}
          confirmLabel={t(dialog === 'discard' || !session.localCopies ? 'close.discard' : 'close.confirm')}
          danger={dialog === 'discard' || !session.localCopies}
          onClose={() => setDialog(null)}
          onConfirm={() => void close()}
          extra={
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await saveNow();
                if (!hasUnsavedFileChanges()) void close();
              }}
            >
              {t('close.saveFirst')}
            </button>
          }
        />
      )}
    </div>
  );
}

/**
 * Статус сохранения — спокойно и понятно:
 *  «Сохранено» · «Сохраняется…» · «Только в браузере» (файл ещё не создан) ·
 *  «Не сохранено в файл» (файл есть, но отстаёт) · «Автосохранение на паузе».
 */
function SaveStatus({ session }: { session: Session }) {
  const { t } = useTranslation();
  const name = session.fileName ?? '';
  const neverSaved = session.localCopies && session.browserRevision === session.revision && !session.fileName;
  let icon;
  let text: string;
  let hint: string;
  let cls = 'status';
  if (session.saveError) {
    icon = <CircleExclamationPoint size={15} />;
    text = t('library.failed');
    hint = t('save.autosaveFailed');
    cls += ' status-warn';
  } else if (session.savingToFile) {
    icon = <LoaderCircle size={15} className="spin" />;
    text = t('status.saving');
    hint = text;
  } else if (!hasUnsavedFileChanges(session)) {
    icon = <CircleCheck size={15} />;
    text = t('status.saved');
    hint = session.handle ? t('status.savedToFile', { name }) : t('status.downloaded', { name });
    cls += ' status-ok';
  } else if (neverSaved) {
    icon = <HardDrive size={15} />;
    text = t('status.browserOnly');
    hint = t('status.browserOnlyHint');
    cls += ' status-muted';
  } else {
    icon = <CircleExclamationPoint size={15} />;
    text = t('status.unsaved');
    hint = t('status.unsavedHint');
    cls += ' status-warn';
  }

  return (
    <div className="save-status" title={hint}>
      {session.key && <Lock size={14} className="status-lock" aria-label={t('status.locked')} />}
      <span className={cls}>
        {icon}
        <span className="status-text">{text}</span>
      </span>
    </div>
  );
}

/** Текущее время, обновляемое раз в interval мс (для напоминаний) */
function useNow(interval: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}
