import type { TreeData } from './types';
import { parentFamiliesOf, parentsOf } from './queries';

export type ParentRole = 'father' | 'mother' | 'parent';
export function missingRoles(sexes: string[]): ParentRole[] {
  if (!sexes.length) return ['father', 'mother'];
  if (sexes.length > 1) return [];
  return [sexes[0] === 'M' ? 'mother' : sexes[0] === 'F' ? 'father' : 'parent'];
}
export function parentKinds(tree: TreeData, id: string) {
  if (!tree.people[id] || tree.people[id].unresolvedParents) return [];
  const origins = parentFamiliesOf(tree, id).filter((f) =>
    f.children.some((c) => c.id === id && c.relation === 'birth'),
  );
  if (origins.length > 1) return [];
  return missingRoles(
    parentsOf(tree, id)
      .filter((p) => p.relation === 'birth')
      .map(({ person: p }) => {
        if (p.sex !== 'U') return p.sex;
        const link = origins[0]?.gedcom?.record?.children?.find(
          (n) => p.gedcom?.xref && n.value === '@' + p.gedcom.xref + '@',
        );
        return link?.tag === 'HUSB' ? 'M' : link?.tag === 'WIFE' ? 'F' : 'U';
      }),
  );
}
