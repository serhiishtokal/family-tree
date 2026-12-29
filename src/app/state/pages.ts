import { useCallback, useLayoutEffect, useState, useSyncExternalStore, type ComponentType } from 'react';
import { createHashRouter, type RouterState } from 'react-router';
import { getState, restoreView, subscribe, switchTree, type Session } from './store';
import { closeContextMenu, getHighlight, setHighlight, subscribeUi } from './ui';
import { DEFAULT_CHART } from './viewKinds';
import { getView, setView, subscribeView, type ViewMode } from './view';
import { address, isPersonKey, newNavigation, paths, validVisit, visit, type Page, type Visit } from './navigation';

// React Router owns the browser history. The tab keeps a bounded cache of
// snapshots keyed by its entries. Browser history.state never contains records,
// relationship labels, search terms, or the user's in-progress edits.
interface Entry {
  key: string;
  pathname: string;
  page: Page;
  stop?: Visit;
  expired?: boolean;
  fields: Map<string, unknown>;
}
type Step = { delta: number; entry: Entry };
interface Screen {
  current: Entry;
  back?: Step;
  forward?: Step;
  restoreKey: number;
}

let router: ReturnType<typeof createHashRouter>;
let entries: Entry[] = [];
let index = 0;
let restoreKey = 0;
let lastWorkspace: Entry | undefined;
let token: symbol | undefined;
let screen: Screen;
const listeners = new Set<() => void>();

function step(direction: -1 | 1): Step | undefined {
  const s = getState().session;
  for (let i = index + direction; i >= 0 && i < entries.length; i += direction) {
    const entry = entries[i];
    if (!entry.expired && (!entry.stop || (s && validVisit(entry.stop, s)))) return { delta: i - index, entry };
  }
}

function publish() {
  screen = { current: entries[index], back: step(-1), forward: step(1), restoreKey };
  listeners.forEach((listener) => listener());
}

function listen(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePages = () => useSyncExternalStore(listen, () => screen);
export const go = (delta: number) => void router.navigate(delta);
export const home = () => {
  if (screen.current.page !== 'home') void router.navigate('/');
};
export const settings = () => void router.navigate(paths.settings);

export function resume() {
  const s = getState().session;
  if (!s) return;
  const entry = lastWorkspace;
  if (entry?.stop && validVisit(entry.stop, s)) {
    const delta = entries.indexOf(entry) - index;
    if (Math.abs(delta) === 1 && entries.includes(entry)) return go(delta);
    restore(entry.stop);
  }
  writeWorkspace(snapshot(getState().session!), false);
}

function snapshot(s: Session) {
  return visit(s, getView(), getHighlight());
}

function restore(stop: Visit) {
  const { focusId, selectedId, tab, navigation, view, highlight, revision } = stop;
  setView(view);
  setHighlight(revision === getState().session?.revision ? highlight : null);
  restoreView({ focusId, selectedId, tab, navigation: newNavigation(navigation.position) });
}

// No loaders or server requests. Multiple store updates from one user action
// (e.g. select a source citation and open Records) make a single history entry.
let queued = false;
function scheduleSync() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    sync();
  });
}

function sync() {
  const s = getState().session;
  const current = entries[index];
  if (!s) {
    if (token) {
      token = undefined;
      lastWorkspace = undefined;
      entries = [];
      index = 0;
      void router.navigate('/', { replace: true });
    }
    return;
  }
  if (token !== s.token) {
    token = s.token;
    const { page } = current;
    const pending = page !== 'home' && page !== 'settings';
    if (pending) applyBookmark(router.state, page, s);
    else if (!s.example) setView({ mode: 'tree', chart: DEFAULT_CHART, artDescRoot: undefined });
    writeWorkspace(snapshot(getState().session!), pending);
    return;
  }
  const prev = current.stop;
  if (!prev) return;
  const next = snapshot(s);
  const sameTree = prev.treeId === next.treeId;
  const samePage = sameTree && prev.view.mode === next.view.mode;
  const focused = next.focusId !== prev.focusId;
  const selected =
    prev.selectedId !== next.selectedId && ['tree', 'list', 'timeline', 'calendar'].includes(next.view.mode);
  const edited = next.revision !== prev.revision;
  if (!sameTree) {
    // Changing the active tree ends the previous tree's navigation session.
    for (const entry of entries) {
      if (!entry.stop) continue;
      entry.expired = true;
      entry.stop = undefined;
      entry.fields.clear();
    }
  }
  if (!samePage || focused || selected) {
    // A double-click delivers a preview click before centering. Coalesce them.
    const overview = prev.navigation !== next.navigation && next.navigation.frame === 'whole';
    const preview = !overview && samePage && focused && prev.selectedId === next.focusId && prev.selectedId !== prev.focusId;
    const dismiss = !overview && samePage && selected && !next.selectedId && !focused;
    const previous = entries[index - 1]?.stop;
    if (
      dismiss &&
      previous &&
      validVisit(previous, s) &&
      previous.view.mode === next.view.mode &&
      previous.focusId === next.focusId &&
      (!previous.selectedId || edited)
    )
      return go(-1);
    const replace =
      preview ||
      dismiss ||
      !sameTree ||
      (edited && !!prev.selectedId && !s.history.present.active.people[prev.selectedId]);
    writeWorkspace(next, replace);
  } else {
    current.stop = next;
    if (edited) publish();
  }
}

function writeWorkspace(stop: Visit, replace: boolean) {
  // A later pan on this chart must not move any earlier visit to the same person.
  const previous = entries[index]?.stop;
  if (previous) previous.navigation = newNavigation(previous.navigation.position);
  void router.navigate(address(stop), { replace });
}

function applyBookmark(state: RouterState, page: ViewMode, s: Session) {
  const { person, focus } = state.matches.at(-1)!.params;
  const archive = s.history.present;
  const id = person ?? focus;
  let tree = archive.active;
  if (isPersonKey(id) && !Object.hasOwn(tree.people, id)) {
    const matches = archive.others.filter((other) => Object.hasOwn(other.people, id));
    if (matches.length === 1) {
      tree = matches[0];
      switchTree(tree);
    }
  }
  const exists = (id?: string) => isPersonKey(id) && Object.hasOwn(tree.people, id);
  setView({ mode: page, chart: DEFAULT_CHART, artDescRoot: undefined });
  restoreView({
    selectedId: exists(person) ? person : undefined,
    // With no explicit chart center, a fresh profile link starts at that
    // person. In-tab history still restores its exact selection and center.
    focusId: exists(focus) ? focus : page === 'tree' && exists(person) ? person : tree.rootPersonId,
    navigation: exists(focus) || exists(person) ? { frame: 'person' } : newNavigation(),
    tab: 'main',
  });
  setHighlight(null);
}

function arrive(state: RouterState) {
  const { key, pathname } = state.location;
  const s = getState().session;
  const action = state.historyAction;
  const match = state.matches.at(-1)!;
  const page = (match.route.handle ?? match.route.id) as Page;
  const existing =
    action === 'POP' ? entries.findIndex((entry) => entry.key === key && entry.pathname === pathname) : -1;
  closeContextMenu();
  if (existing >= 0) {
    const direction = existing < index ? -1 : 1;
    index = existing;
    const target = entries[index];
    if (s && (target.expired || (target.stop && !validVisit(target.stop, s)))) {
      const skip = step(direction);
      if (skip) return go(skip.delta);
      return writeWorkspace(snapshot(s), true);
    }
    if (target.stop && s) restore(target.stop);
    restoreKey++;
  } else {
    const entry: Entry = { key, pathname, page, fields: new Map() };
    if (page !== 'home' && page !== 'settings' && s) {
      if (action === 'POP') {
        applyBookmark(state, page, s);
        restoreKey++;
      } else if (lastWorkspace?.page === page && lastWorkspace.stop?.treeId === s.history.present.active.id) {
        entry.fields = new Map(lastWorkspace.fields);
      }
      entry.stop = snapshot(getState().session!);
    }
    if (action === 'POP') {
      // Direct links, manual hash edits or an entry outside the snapshot cache.
      entries = [entry];
      index = 0;
    } else if (action === 'REPLACE' || !entries.length) entries[index] = entry;
    else {
      entries.splice(index + 1, Infinity, entry);
      if (entries.length > 100) entries.shift();
      index = entries.length - 1;
    }
  }
  if (entries[index].stop) lastWorkspace = entries[index];
  publish();
}

export function startRouter(Component: ComponentType) {
  // Commit blur-only fields while their original person is still mounted.
  window.addEventListener('popstate', () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  history.scrollRestoration = 'manual';
  router = createHashRouter([
    ...Object.entries(paths).map(([id, path]) => ({ id, path, Component })),
    { id: 'list-profile', handle: 'list', path: '/people/:person', Component },
    { id: 'focus-profile', handle: 'tree', path: '/tree/:focus/profile/:person', Component },
    { id: 'focus', handle: 'tree', path: '/tree/:focus', Component },
    ...['tree', 'timeline', 'calendar'].map((id) => ({
      id: id + '-profile',
      handle: id,
      path: '/' + id + '/profile/:person',
      Component,
    })),
    { id: 'missing', path: '*', Component },
  ]);
  let location: RouterState['location'] | undefined;
  function changed(state: RouterState) {
    if (state.location === location) return;
    location = state.location;
    const match = state.matches.at(-1)!;
    const { person, focus } = match.params;
    const id = match.route.id;
    if (
      id === 'missing' ||
      (person && !isPersonKey(person)) ||
      (focus && !isPersonKey(focus)) ||
      (!window.location.hash && !entries.length)
    ) {
      void router.navigate('/', { replace: true });
      return;
    }
    arrive(state);
  }
  router.subscribe(changed);
  changed(router.state);
  subscribe(scheduleSync);
  subscribeView(scheduleSync);
  subscribeUi(scheduleSync);
  return router;
}

// Per-visit UI state. Restoring a page remounts its controls with the values
// captured before leaving. No browser storage is needed for these fields.
export function usePageState<T>(key: string, initial: T) {
  const { fields } = usePages().current;
  const [value, setValue] = useState<T>(() => (fields.has(key) ? (fields.get(key) as T) : initial));
  useLayoutEffect(() => {
    fields.set(key, value);
  }, [fields, key, value]);
  return [value, setValue] as const;
}

export function usePageScroll<T extends HTMLElement>(key: string) {
  const { fields } = usePages().current;
  return useCallback(
    (node: T | null) => {
      if (!node) return;
      const saved = fields.get(key) as [number, number] | undefined;
      if (saved) node.scrollTo(...saved);
      const save = () => fields.set(key, [node.scrollLeft, node.scrollTop]);
      node.addEventListener('scroll', save);
      return () => node.removeEventListener('scroll', save);
    },
    [fields, key],
  );
}
