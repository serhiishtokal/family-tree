import type { TreeData } from './types';
import { randomId } from './ids';

// The whole archive, including tree membership, participates in undo and redo.
// Immutable binary payloads are held outside history and referenced by ID.
export interface FamilyArchive {
  id: string;
  updatedAt: string;
  active: TreeData;
  others: TreeData[];
}

export function newArchive(active: TreeData): FamilyArchive {
  return { id: randomId('A'), updatedAt: active.updatedAt, active, others: [] };
}

export const treesOf = (archive: FamilyArchive) => [archive.active, ...archive.others];

export function activateTree(archive: FamilyArchive, active: TreeData): FamilyArchive {
  return { ...archive, active, others: treesOf(archive).filter((tree) => tree.id !== active.id) };
}

export type MediaStore = Readonly<Record<string, Uint8Array>>;

export function filesOf(tree: TreeData) {
  const files = new Map<string, string>();
  for (const p of Object.values(tree.people)) {
    for (const photo of p.photos ?? [])
      files.set(photo.id, 'photos/' + photo.id + '.' + photo.mime.split('/')[1]);
    for (const file of p.attachments ?? []) files.set(file.id, 'attachments/' + file.id);
  }
  return files;
}
