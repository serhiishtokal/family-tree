import { all, unref, v, type Genealogy, type Family } from './gedcom';

export type ParentRole = 'father' | 'mother' | 'parent';
export const roleTitle = { father: 'Add father', mother: 'Add mother', parent: 'Add parent' } as const;
export function missingRoles(sexes: string[]): ParentRole[] {
  if (!sexes.length) return ['father', 'mother'];
  if (sexes.length > 1) return [];
  return [sexes[0] === 'M' ? 'mother' : sexes[0] === 'F' ? 'father' : 'parent'];
}

// Count actual people and any unresolved pointers. Never fill a role whose record is missing.
export function availableParents(data: Genealogy, child: string, family?: Family): ParentRole[] {
  const origins = data.origin.get(child) ?? [];
  const person = data.byId.get(child);
  if (!person || all(person, 'FAMC').some((n) => !data.family.has(unref(n.val)))) return [];
  if (!family && origins.length === 1) family = data.family.get(origins[0]);
  if (!family && origins.length > 1) return [];
  if (!family) return missingRoles([]);
  if (all(family.f, 'HUSB').length + all(family.f, 'WIFE').length >= 2) return [];
  const roles = family.parents.map((id) => {
    const sex = v(data.byId.get(id), 'SEX');
    if (sex === 'M' || sex === 'F') return sex;
    if (unref(v(family.f, 'HUSB')) === id) return 'M';
    if (unref(v(family.f, 'WIFE')) === id) return 'F';
    return 'U';
  });
  for (const tag of ['HUSB', 'WIFE']) {
    if (all(family.f, tag).some((a) => !family.parents.includes(unref(a.val)))) return [];
  }
  return missingRoles(roles);
}
