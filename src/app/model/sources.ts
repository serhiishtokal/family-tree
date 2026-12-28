import type { GedNode, Person, TreeData } from './types';
import { child, pointer } from '../gedcom/lines';

export interface Citation {
  personId: string;
  sourceId: string;
  detail: string;
  tag: string;
}

export function citationsOf(person: Person) {
  const result: Citation[] = [];
  const walk = (nodes: GedNode[], context: string) => {
    for (const n of nodes) {
      if (n.tag === 'SOUR') {
        result.push({
          personId: person.id,
          sourceId: pointer(n.value) ?? n.value ?? '',
          detail: [
            child(n, 'PAGE')?.value,
            child(child(n, 'DATA'), 'DATE')?.value,
            child(child(n, 'DATA'), 'TEXT')?.value,
          ]
            .filter(Boolean)
            .join(' · '),
          tag: context,
        });
      }
      if (n.children) walk(n.children, n.tag);
    }
  };
  // The original record also covers nested citations outside the editor's typed event fields.
  if (person.gedcom?.record) walk(person.gedcom.record.children ?? [], 'INDI');
  else {
    walk(person.gedcom?.extra ?? [], 'INDI');
    for (const [tag, nodes] of Object.entries(person.gedcom?.events ?? {})) walk(nodes, tag);
    for (const event of person.events ?? []) walk(event.gedcom ?? [], event.type);
  }
  for (const record of person.gedcom?.mergedRecords ?? []) walk(record.children ?? [], 'INDI');
  return result;
}

export function sourcesOf(tree: TreeData) {
  const sources = new Map<string, { name: string; record?: GedNode; citations: Citation[] }>();
  for (const record of tree.gedcomRecords ?? []) {
    if (record.tag === 'SOUR' && record.xref)
      sources.set(record.xref, { name: child(record, 'TITL')?.value ?? record.xref, record, citations: [] });
  }
  for (const p of Object.values(tree.people)) {
    for (const citation of citationsOf(p)) {
      const id = citation.sourceId;
      if (!sources.has(id)) sources.set(id, { name: id || 'SOUR', citations: [] });
      sources.get(id)!.citations.push(citation);
    }
  }
  return sources;
}
