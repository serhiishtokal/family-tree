import { parentFamiliesOf } from '../model/queries';
import type { PersonId, TreeData } from '../model/types';
import type { ChartLayout, LinkLine } from './types';

// Walk exactly two generations. Keep the child as well as the family ID so
// a shared connector never lights the other children's branches.
export function ancestry(tree: TreeData, selectedId?: PersonId) {
  const people = new Set<PersonId>();
  const children = new Map<string, Set<PersonId>>();
  const parents = new Map<PersonId, Set<PersonId>>();
  let generation = new Set(selectedId ? [selectedId] : []);
  for (let depth = 0; depth < 2; depth++) {
    const next = new Set<PersonId>();
    for (const id of generation) {
      for (const family of parentFamiliesOf(tree, id)) {
        for (const parent of family.partners) {
          if (!tree.people[parent] || parent === selectedId) continue;
          const siblings = children.get(family.id) ?? new Set<PersonId>();
          siblings.add(id);
          children.set(family.id, siblings);
          const direct = parents.get(id) ?? new Set<PersonId>();
          direct.add(parent);
          parents.set(id, direct);
          if (!people.has(parent)) next.add(parent);
          people.add(parent);
        }
      }
    }
    generation = next;
  }
  return {
    selectedId,
    people,
    includes(familyId?: string, childId?: string) {
      if (!familyId) return false;
      const branch = children.get(familyId);
      return !!branch && (!childId || branch.has(childId));
    },
    connects(a: PersonId, b: PersonId) {
      return !!(parents.get(a)?.has(b) || parents.get(b)?.has(a));
    },
  };
}

export type Ancestry = ReturnType<typeof ancestry>;

export function ancestryLines(chart: ChartLayout, trace: Ancestry): LinkLine[] {
  if (!trace.people.size) return [];
  const result: LinkLine[] = [];
  for (const line of chart.connectors ?? chart.lines) {
    if (!trace.includes(line.familyId, line.childId)) continue;
    // The full horizontal line spans all siblings. Draw only the portion
    // between this child's drop and the junction below the parents.
    const start = line.points[0];
    if (start && line.lead?.some(([x, y]) => x !== start[0] || y !== start[1])) {
      result.push({ key: line.key + '-join', points: [...line.lead, start] });
    }
    result.push(line);
  }
  return result;
}
