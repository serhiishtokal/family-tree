import type { PersonTab, Session } from './store';
import type { HighlightState } from './ui';
import type { ViewMode, ViewState } from './view';

// The canvas writes its position without re-rendering the rest of the app.
export interface ChartPosition {
  dx: number;
  dy: number;
  scale: number;
  fitted?: boolean;
}
export interface Navigation {
  position?: ChartPosition;
  frame?: 'person' | 'whole';
}

export const newNavigation = (position?: ChartPosition): Navigation => ({ position });
export const positionOf = (navigation: Navigation) => navigation.position;
export function rememberPosition(navigation: Navigation, position: ChartPosition) {
  navigation.position = position;
}

export type Page = 'home' | 'settings' | ViewMode;
export const paths: Record<Page, string> = {
  home: '/',
  settings: '/settings',
  list: '/people',
  tree: '/tree',
  calendar: '/calendar',
  timeline: '/timeline',
  sources: '/sources',
  media: '/media',
  reports: '/reports',
};

export function pageTitle(page: Page) {
  if (page === 'home') return 'nav.home';
  if (page === 'settings') return 'settings.title';
  if (page === 'list') return 'people.title';
  if (page === 'media' || page === 'reports' || page === 'sources') return 'library.' + page;
  return 'view.' + page;
}

// Only generated, opaque person keys may appear in bookmarks. Never encode a
// display name, GEDCOM reference, filename or search query in a URL.
export function isPersonKey(value?: string): value is string {
  return !!value && /^P[a-z0-9]{12}$/.test(value);
}

export interface Visit {
  treeId: string;
  rootId?: string;
  focusId?: string;
  selectedId?: string;
  tab: PersonTab;
  navigation: Navigation;
  view: ViewState;
  highlight: HighlightState | null;
  revision: number;
}

export function visit(s: Session, view: ViewState, highlight: HighlightState | null): Visit {
  const { focusId, selectedId, tab, navigation, revision } = s;
  return {
    treeId: s.history.present.active.id,
    rootId: s.history.present.active.rootPersonId,
    focusId,
    selectedId,
    tab,
    navigation,
    view,
    highlight,
    revision,
  };
}

export function address(stop: Visit) {
  const {
    view: { mode },
    selectedId,
    focusId,
  } = stop;
  const path = paths[mode];
  if (mode === 'list' && isPersonKey(selectedId)) return path + '/' + selectedId;
  const base = mode === 'tree' && focusId !== selectedId && focusId !== stop.rootId && isPersonKey(focusId)
    ? path + '/' + focusId
    : path;
  if ((mode === 'tree' || mode === 'timeline' || mode === 'calendar') && isPersonKey(selectedId)) {
    return base + '/profile/' + selectedId;
  }
  return base;
}

export function validVisit(stop: Visit, s: Session) {
  const tree = s.history.present.active;
  return (
    tree.id === stop.treeId &&
    (!stop.focusId || !!tree.people[stop.focusId]) &&
    (!stop.selectedId || !!tree.people[stop.selectedId])
  );
}
