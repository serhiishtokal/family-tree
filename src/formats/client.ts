import type { Job } from './worker';
import { pack, unpack } from './document';
import { LoadError } from '../app/model/validate';

export function archiveJob(job: Extract<Job, { action: 'write' }>): ReturnType<typeof pack>;
export function archiveJob(job: Extract<Job, { action: 'read' }>): ReturnType<typeof unpack>;
export async function archiveJob(job: Job) {
  const source =
    typeof document === 'undefined' ? null : document.getElementById('archive-worker')?.textContent;
  if (!source || typeof Worker === 'undefined')
    return job.action === 'read' ? unpack(job.bytes) : pack(job.archive, job.media);
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  let worker: Worker | undefined;
  try {
    const process = (worker = new Worker(url));
    return await new Promise<Uint8Array | Awaited<ReturnType<typeof unpack>>>((resolve, reject) => {
      process.onmessage = ({ data }) =>
        data.error ? reject(new LoadError(data.error)) : resolve(data.result);
      process.onerror = process.onmessageerror = () => reject(new LoadError('corrupt'));
      // The editor retains ownership of every buffer, including past undo states.
      process.postMessage(job);
    });
  } finally {
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
