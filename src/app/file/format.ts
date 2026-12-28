import { archiveJob } from '../../formats/client';
import { filesOf, treesOf, type FamilyArchive, type MediaStore } from '../model/archive';
import { LoadError } from '../model/validate';
import { decrypt, encrypt, isEncrypted, type EncryptionKey } from './crypto';

export type { MediaStore } from '../model/archive';
export const MIME = 'application/octet-stream';
export const FILE_EXTENSION = '.familytree';

export async function serializeArchive(archive: FamilyArchive, key: EncryptionKey | null, media: MediaStore) {
  // Don't clone deleted originals or other branches' documents into the worker.
  const linked: Record<string, Uint8Array> = Object.create(null);
  for (const tree of treesOf(archive)) {
    for (const id of filesOf(tree).keys()) if (Object.hasOwn(media, id)) linked[id] = media[id];
  }
  const zip = await archiveJob({ action: 'write', archive, media: linked });
  return key ? encrypt(zip, key) : zip;
}

export async function deserializeArchive(bytes: Uint8Array, password?: string) {
  let key: EncryptionKey | null = null;
  if (isEncrypted(bytes)) {
    if (password === undefined) throw new LoadError('needsPassword');
    const result = await decrypt(bytes, password);
    key = result.key;
    bytes = result.plain;
  }
  const data = await archiveJob({ action: 'read', bytes });
  return { ...data, key };
}
