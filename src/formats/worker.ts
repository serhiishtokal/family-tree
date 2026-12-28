import { pack, unpack } from './document';
import type { FamilyArchive, MediaStore } from '../app/model/archive';
import { LoadError } from '../app/model/validate';

export type Job =
  | { action: 'read'; bytes: Uint8Array }
  | { action: 'write'; archive: FamilyArchive; media: MediaStore };
export const processArchive = (job: Job) =>
  job.action === 'read' ? unpack(job.bytes) : pack(job.archive, job.media);

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const result = await processArchive(data);
    const bytes = result instanceof Uint8Array ? [result] : Object.values(result.media);
    const transfer = [...new Set(bytes.map((b) => b.buffer))];
    self.postMessage({ result }, { transfer });
  } catch (e) {
    self.postMessage({ error: e instanceof LoadError ? e.code : 'corrupt' });
  }
};
