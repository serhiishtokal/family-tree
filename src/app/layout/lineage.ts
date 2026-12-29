import { parentFamiliesOf, unionsOf } from '../model/queries';
import type { FamilyId, PersonId, TreeData } from '../model/types';
import type { ChartLayout, LinkLine } from './types';

// Keep the nearest two generations readable when framing a focused person.
export function nearestAncestors(tree: TreeData, id: PersonId) {
  const people = new Set<PersonId>();
  const addParents = (child: PersonId) => {
    for (const family of parentFamiliesOf(tree, child)) {
      for (const parent of family.partners) {
        if (tree.people[parent] && parent !== id) people.add(parent);
      }
    }
  };
  addParents(id);
  for (const parent of [...people]) addParents(parent);
  return people;
}

// Set iteration visits each person once even for shared ancestors or cycles.
// Record each link before deduplicating the next person to keep both paths.
export function ancestorsIncludingSelf(
  tree: TreeData,
  id: PersonId,
  connect?: (family: FamilyId, parent: PersonId, child: PersonId) => void,
) {
  const people = new Set<PersonId>();
  if (tree.people[id]) people.add(id);
  for (const child of people) {
    for (const family of parentFamiliesOf(tree, child)) {
      for (const parent of family.partners) {
        if (!tree.people[parent] || parent === id || parent === child) continue;
        connect?.(family.id, parent, child);
        people.add(parent);
      }
    }
  }
  return people;
}

export type LineageRole = 'ancestor' | 'descendant';

export function lineage(tree: TreeData, selectedId?: PersonId) {
  const descendants = new Set<PersonId>();
  const branches = new Map<FamilyId, { parents: Set<PersonId>; children: Set<PersonId> }>();

  function connect(family: FamilyId, parent: PersonId, child: PersonId) {
    let branch = branches.get(family);
    if (!branch) {
      branch = { parents: new Set(), children: new Set() };
      branches.set(family, branch);
    }
    branch.parents.add(parent);
    branch.children.add(child);
  }

  // Walk each direction separately so we never turn into a sibling or in-law branch.
  const ancestors = selectedId ? ancestorsIncludingSelf(tree, selectedId, connect) : new Set<PersonId>();
  if (selectedId && tree.people[selectedId]) {
    ancestors.delete(selectedId);
    descendants.add(selectedId);
    for (const parent of descendants) {
      for (const family of unionsOf(tree, parent)) {
        for (const { id: child } of family.children) {
          if (!tree.people[child] || child === selectedId || child === parent) continue;
          connect(family.id, parent, child);
          descendants.add(child);
        }
      }
    }
    descendants.delete(selectedId);
  }

  function includes(familyId?: FamilyId, childId?: PersonId, parentId?: PersonId) {
    const branch = familyId && branches.get(familyId);
    return !!branch && (!childId || branch.children.has(childId)) && (!parentId || branch.parents.has(parentId));
  }

  return {
    selectedId,
    ancestors,
    descendants,
    includes,
    role(id: PersonId): LineageRole | undefined {
      if (ancestors.has(id)) return 'ancestor';
      if (descendants.has(id)) return 'descendant';
    },
    connects(parent: PersonId, child: PersonId) {
      if (!branches.size) return false;
      return parentFamiliesOf(tree, child).some((f) => includes(f.id, child, parent));
    },
  };
}

export type Lineage = ReturnType<typeof lineage>;

export function lineageLines(chart: ChartLayout, trace: Lineage): LinkLine[] {
  if (!trace.ancestors.size && !trace.descendants.size) return [];
  const result: LinkLine[] = [];
  for (const line of chart.connectors ?? chart.lines) {
    if (!trace.includes(line.familyId, line.childId)) continue;
    if (line.pair) {
      // Only follow the side(s) of the couple that lead to the selection.
      const [first, last] = line.pair.map((id) => trace.includes(line.familyId, undefined, id));
      if (!first && !last) continue;
      const joint = Math.floor(line.points.length / 2);
      if (first && last) result.push(line);
      else result.push({ ...line, points: first ? line.points.slice(0, joint + 1) : line.points.slice(joint) });
      continue;
    }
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
