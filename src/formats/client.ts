import type { Job, Reply } from './worker';
import type { Library, Bytes } from '../core/library';

export function archiveJob(job: Extract<Job, { action: 'read' }>, form: HTMLElement): Promise<Library>;
export function archiveJob(job: Extract<Job, { action: 'write' }>, form: HTMLElement): Promise<Bytes>;
export async function archiveJob(job: Job, form: HTMLElement) {
  const source = document.getElementById('archive-worker')!.textContent!;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const dialog = document.querySelector('dialog')!;
  let worker: Worker | undefined;
  let observer: MutationObserver | undefined;
  try {
    const process = (worker = new Worker(url));
    return await new Promise<Library | Bytes>((resolve, reject) => {
      function cancelIfClosed() {
        if (!dialog.open || !form.isConnected) reject(Error('Cancelled'));
      }
      observer = new MutationObserver(cancelIfClosed);
      observer.observe(dialog, { childList: true, attributes: true, attributeFilter: ['open'] });
      process.onmessage = ({ data }: MessageEvent<Reply>) =>
        'error' in data ? reject(Error(data.error)) : resolve(data.result);
      process.onerror = process.onmessageerror = () =>
        reject(Error('Unable to run the archive worker. Try a current browser.'));
      // Never transfer the live library when saving. Editing must still work after a cancelled download.
      process.postMessage(job, job.action === 'read' ? [job.input] : []);
      cancelIfClosed();
    });
  } finally {
    observer?.disconnect();
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
