import { importGedcomFile } from '../gedcom/import';
import { randomId } from '../model/ids';
import { readPhoto, ImageError } from './images';

// Build an unpublished tree before putting it into the session. A single image
// inside GEDZIP can be linked to more than one person with different captions.
export async function readGedcom(bytes: Uint8Array, name: string) {
  const { tree, photos, report, attachments } = importGedcomFile(bytes, name);
  const media: Record<string, Uint8Array> = Object.create(null);
  for (const entry of attachments) {
    const id = randomId('file');
    const name = entry.name.split(/[\\/]/).pop() || 'attachment';
    (tree.people[entry.personId].attachments ??= []).push({ id, name });
    media[id] = entry.bytes;
  }
  let photosFailed = 0;
  for (const entry of photos) {
    const owner = tree.people[entry.personId];
    const fileName = entry.name.split(/[\\/]/).pop() || 'photo';
    try {
      const { photo } = await readPhoto(entry.bytes, fileName);
      photo.sourcePath = entry.name;
      if (entry.caption) photo.caption = entry.caption;
      (owner.photos ??= []).push(photo);
      media[photo.id] = entry.bytes;
    } catch (error) {
      if (!(error instanceof ImageError)) throw error;
      const id = randomId('file');
      (owner.attachments ??= []).push({ id, name: fileName });
      media[id] = entry.bytes;
      photosFailed++;
    }
  }
  return { tree, media, report: { ...report, photos: report.photos - photosFailed, photosFailed } };
}
