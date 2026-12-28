import { pointer } from '../gedcom/lines';
import type { GedcomExtra, GedNode, TreeData } from './types';
import type { MediaStore } from './archive';
import { randomId } from './ids';

// Record numbers are local to the file which supplied them. Work on a private
// copy so a merge never changes the preview, the base tree or an undo entry.
function visitRecords(tree: TreeData, visit: (node: GedNode | GedcomExtra) => void) {
  function walk(node: GedNode) {
    visit(node);
    node.children?.forEach(walk);
  }
  function extras(data?: GedcomExtra) {
    if (!data) return;
    visit(data);
    if (data.record) walk(data.record);
    data.mergedRecords?.forEach(walk);
    data.extra?.forEach(walk);
    for (const group of Object.values(data.events ?? {})) group.forEach(walk);
  }
  tree.gedcomRecords?.forEach(walk);
  for (const person of Object.values(tree.people)) {
    extras(person.gedcom);
    for (const event of person.events ?? []) event.gedcom?.forEach(walk);
  }
  for (const family of Object.values(tree.families)) extras(family.gedcom);
}

export function separateReferences(base: TreeData, incoming: TreeData) {
  const occupied = new Set<string>();
  const collect = (into: Set<string>) => (node: GedNode | GedcomExtra) => {
    if (node.xref) into.add(node.xref);
    const ref = 'value' in node && pointer(node.value);
    if (ref) into.add(ref);
  };
  visitRecords(base, collect(occupied));
  const refs = new Set<string>();
  visitRecords(incoming, collect(refs));
  const rename = new Map<string, string>();
  let seq = 0;
  for (const ref of refs) {
    if (!occupied.has(ref)) continue;
    let id;
    do id = 'M' + ++seq;
    while (occupied.has(id) || refs.has(id));
    rename.set(ref, id);
  }
  if (!rename.size) return incoming;
  const copy = structuredClone(incoming);
  visitRecords(copy, (node) => {
    if (node.xref) node.xref = rename.get(node.xref) ?? node.xref;
    const ref = 'value' in node && pointer(node.value);
    if (ref && rename.has(ref) && 'value' in node) node.value = '@' + rename.get(ref) + '@';
  });
  return copy;
}

export function combineRecords(a?: GedcomExtra, b?: GedcomExtra): GedcomExtra | undefined {
  if (!a || !b) return a ?? b;
  const result = { ...a };
  result.xref ??= b.xref;
  const records = [a.record, ...(a.mergedRecords ?? []), b.record, ...(b.mergedRecords ?? [])].filter(
    (r): r is GedNode => !!r,
  );
  if (records.length) result.record = records[0];
  if (records.length > 1) result.mergedRecords = records.slice(1);
  if (b.extra?.length) result.extra = [...(a.extra ?? []), ...b.extra];
  if (b.events) {
    const events = { ...a.events };
    for (const [tag, nodes] of Object.entries(b.events)) events[tag] = [...(events[tag] ?? []), ...nodes];
    result.events = events;
  }
  return result;
}

// Only import bytes used in the chosen tree. An ID may be in use by another
// tree in this archive, or by an earlier revision still available through Undo.
export function prepareMedia(existing: MediaStore, tree: TreeData, incoming: MediaStore) {
  const media: Record<string, Uint8Array> = Object.create(null);
  const rename = new Map<string, string>();
  function rekey<T extends { id: string }>(item: T): T {
    const id = item.id;
    if (!rename.has(id)) {
      const bytes = incoming[id];
      if (!bytes) throw new Error('Missing media');
      const old = existing[id];
      if (!old) media[id] = bytes;
      else if (old.length !== bytes.length || !old.every((v, i) => bytes[i] === v)) {
        let next;
        do next = randomId('file');
        while (existing[next] || media[next] || incoming[next]);
        rename.set(id, next);
        media[next] = bytes;
      }
    }
    return rename.has(id) ? { ...item, id: rename.get(id)! } : item;
  }
  const people = { ...tree.people };
  for (const person of Object.values(people)) {
    if (person.photos || person.attachments)
      people[person.id] = {
        ...person,
        photos: person.photos?.map(rekey),
        attachments: person.attachments?.map(rekey),
      };
  }
  return { tree: { ...tree, people }, media };
}
