import { read, write } from './archive';
import type { Library, Bytes } from '../core/library';

export type Job = { action: 'read'; input: ArrayBuffer } | { action: 'write'; input: Library };
export type Reply = { result: Library | Bytes } | { error: string };

// Return ownership of the byte buffers to the editor without copying every image.
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    if (data.action === 'read') {
      const result = await read(data.input);
      const buffers = new Set(Object.values(result.binaries).map((p) => p.bytes.buffer));
      for (const t of result.trees) for (const a of t.attachments) buffers.add(a.bytes.buffer);
      self.postMessage({ result }, { transfer: [...buffers] });
    } else {
      const result = await write(data.input);
      self.postMessage({ result }, { transfer: [result.buffer] });
    }
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Archive processing failed.' });
  }
};
