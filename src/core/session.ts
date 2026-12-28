import { emptyLibrary, emptyTree, type Library, type Tree } from './library';
import { index, parse, serialize, unique, type GedNode } from './gedcom';

// UI navigation is separate from the on-disk library.
function navigation() {
  return {
    focus: '',
    selected: '',
    mode: 'family',
    view: 'tree',
    pane: 'Facts',
    openPanel: true,
    sortMode: 'Name',
    filterMode: 'All',
    query: '',
    sourceId: '',
  };
}
export const state = {
  ...navigation(),
  db: emptyLibrary(),
  tree: emptyTree(),
  records: [] as GedNode[],
  D: index([]),
  dirty: false,
  pending: false,
  revision: 0,
};

export function rec(id: string) {
  return state.D.byId.get(id)!;
}
export function fam(id: string) {
  return state.D.family.get(id)!;
}
export function isSolo(p: GedNode) {
  return !state.D.origin.get(p.id)?.length && !state.D.unions.get(p.id)?.length;
}
export function relativesOf(id: string) {
  const parents: string[] = [],
    siblings: string[] = [],
    partners: string[] = [],
    children: string[] = [];
  for (const i of state.D.origin.get(id) || []) {
    const f = fam(i);
    parents.push(...f.parents);
    siblings.push(...f.kids.filter((k) => k !== id));
  }
  for (const i of state.D.unions.get(id) || []) {
    const f = fam(i);
    partners.push(...f.parents.filter((k) => k !== id));
    children.push(...f.kids);
  }
  return {
    Parents: unique(parents),
    Siblings: unique(siblings),
    Partners: unique(partners),
    Children: unique(children),
  };
}

// The active records are authoritative. Only materialize text when it leaves the editor.
export function flush() {
  if (state.pending) {
    state.tree.ged = serialize(state.records);
    state.pending = false;
  }
}
function activate(db: Library, tree: Tree, records: GedNode[]) {
  const D = index(records);
  const focus = D.origin.has(tree.home) ? tree.home : D.people[0]?.id || '';
  Object.assign(state, navigation(), {
    db,
    tree,
    records,
    D,
    focus,
    selected: focus,
    openPanel: !!focus,
    sourceId: D.sources[0]?.id || '',
    pending: false,
  });
  db.active = tree.key;
  state.revision++;
}
export function switchTree(key: string, db = state.db) {
  const tree = db.trees.find((t) => t.key === key);
  if (!tree) throw Error('Tree not found.');
  if (db === state.db) flush();
  activate(db, tree, parse(tree.ged));
}

function snapshot() {
  const { D, revision, ...rest } = state;
  const db = { ...state.db, trees: state.db.trees.map((t) => ({ ...t })) };
  return { ...rest, db, tree: db.trees.find((t) => t.key === state.tree.key) ?? emptyTree() };
}
export const historyStack: ReturnType<typeof snapshot>[] = [];
function remember(before: ReturnType<typeof snapshot>) {
  historyStack.push(before);
  if (historyStack.length > 40) historyStack.shift();
  state.dirty = true;
}
export function openTree(next: Tree) {
  const before = snapshot();
  const records = parse(next.ged);
  flush();
  activate({ ...state.db, trees: [...state.db.trees, next] }, next, records);
  if (before.tree.key) remember(before);
  state.dirty = true;
}
export function undoChange() {
  const previous = historyStack.pop();
  if (!previous) return false;
  Object.assign(state, previous, { D: index(previous.records), dirty: true });
  state.revision++;
  return true;
}

// Copy only the records being changed. Prior versions share untouched nodes and binary data.
let draft: Map<string, GedNode> | undefined;
export function editable(id: string) {
  if (!draft) throw Error('Edit outside a transaction.');
  const touched = draft.get(id);
  if (touched) return touched;
  const record = rec(id);
  if (!record) throw Error('Record no longer exists.');
  const copy = structuredClone(record);
  const at = state.records.indexOf(record);
  if (at < 0) throw Error('Record was removed.');
  state.records[at] = copy;
  draft.set(id, copy);
  return copy;
}
export function change(fn: () => void, topology = true) {
  const before = snapshot();
  draft = new Map();
  state.records = state.records.slice();
  try {
    fn();
    if (draft.size || state.records.length !== before.records.length) {
      state.D = index(state.records);
      state.pending = true;
      if (topology) state.revision++;
    } else state.records = before.records;
    if (!state.D.origin.has(state.tree.home)) state.tree.home = state.selected || state.D.people[0]?.id || '';
    remember(before);
  } catch (error) {
    Object.assign(state, before, { D: index(before.records) });
    throw error;
  } finally {
    draft = undefined;
  }
}

export function adopt(library: Library) {
  const before = snapshot();
  switchTree(library.active, library);
  if (before.tree.key) remember(before);
  state.dirty = true;
}
