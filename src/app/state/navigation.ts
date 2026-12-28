import type { ViewState } from './view';
import type { HighlightState } from './ui';
import type { PersonTab } from './store';
import type { TreeData } from '../model/types';

type Layout = Pick<ViewState, 'chart' | 'horizontal' | 'up' | 'down' | 'artMode' | 'artUp' | 'artDescRoot'>;

// Screen offset of the focus from the middle of the canvas. It stays valid
// when the profile pane opens or the window changes size.
export interface ChartPosition {
  dx: number;
  dy: number;
  scale: number;
}

export interface Visit {
  id: string;
  profile?: PersonTab;
  layout: Layout;
  position?: ChartPosition;
  path?: { highlight: HighlightState; revision: number };
}

export type Direction = 'back' | 'forward';
export type Navigation = Record<Direction, Visit[]>;

// Only the canvas needs updates during a drag. Each navigation creates a new
// key and leaves no global references to a closed archive or an old tree.
const positions = new WeakMap<Navigation, ChartPosition>();

export function rememberPosition(navigation: Navigation, position: ChartPosition) {
  positions.set(navigation, position);
}

export function positionOf(navigation: Navigation) {
  return positions.get(navigation);
}

export function newNavigation(): Navigation {
  return { back: [], forward: [] };
}

export function visit(
  navigation: Navigation,
  id: string,
  profile: PersonTab | undefined,
  view: ViewState,
): Visit {
  const { chart, horizontal, up, down, artMode, artUp, artDescRoot } = view;
  return {
    id,
    profile,
    layout: { chart, horizontal, up, down, artMode, artUp, artDescRoot },
    position: positionOf(navigation),
  };
}

const MAX_VISITS = 100;

export function focusNext(navigation: Navigation, current: Visit): Navigation {
  return { back: [...navigation.back, current].slice(-MAX_VISITS), forward: [] };
}

// Skip removed people. Undoing a deletion before navigating can restore a stop.
export function destination(navigation: Navigation, direction: Direction, tree: TreeData, focusId?: string) {
  return navigation[direction].findLast((stop) => stop.id !== focusId && tree.people[stop.id]);
}

export function travel(
  navigation: Navigation,
  direction: Direction,
  current: Visit,
  target: Visit,
): Navigation {
  const opposite = direction === 'back' ? 'forward' : 'back';
  const next = {
    ...navigation,
    [direction]: navigation[direction].slice(0, navigation[direction].lastIndexOf(target)),
    [opposite]: [...navigation[opposite], current],
  };
  if (target.position) rememberPosition(next, target.position);
  return next;
}
