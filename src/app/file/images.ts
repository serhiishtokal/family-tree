import { randomId } from '../model/ids';
import type { PersonPhoto, PhotoCrop } from '../model/types';

// Keep original pixels and metadata. Previews never replace originals.
const MAX_INPUT_BYTES = 40 * 1024 * 1024;

export type ImageErrorCode = 'notImage' | 'unsupported' | 'tooBig';

export class ImageError extends Error {
  constructor(public code: ImageErrorCode) {
    super(code);
    this.name = 'ImageError';
  }
}

export function imageType(bytes: Uint8Array) {
  const marker = String.fromCharCode(...bytes.slice(0, 16));
  return bytes[0] === 255 && bytes[1] === 216
    ? 'image/jpeg'
    : marker.slice(1, 4) === 'PNG'
      ? 'image/png'
      : marker.startsWith('RIFF') && marker.slice(8, 12) === 'WEBP'
        ? 'image/webp'
        : marker.startsWith('GIF8')
          ? 'image/gif'
          : marker.startsWith('BM')
            ? 'image/bmp'
            : marker.includes('ftypavif')
              ? 'image/avif'
              : '';
}

export async function readPhoto(file: Blob | Uint8Array, name: string) {
  const size = file instanceof Blob ? file.size : file.byteLength;
  if (size > MAX_INPUT_BYTES) throw new ImageError('tooBig');
  const bytes = file instanceof Blob ? new Uint8Array(await file.arrayBuffer()) : file;
  const mime = imageType(bytes);
  if (!mime) throw new ImageError('notImage');
  const image = new Image();
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  try {
    image.src = url;
    await image.decode();
  } catch {
    throw new ImageError('unsupported');
  } finally {
    URL.revokeObjectURL(url);
  }
  const w = image.naturalWidth,
    h = image.naturalHeight;
  const photo: PersonPhoto = { id: randomId('ph'), mime, name, w, h, crop: defaultCrop(w, h) };
  return { bytes, photo };
}

/** Обрезка по умолчанию: самый большой квадрат, по ширине — по центру, по высоте — ближе к верху (там обычно лицо) */
export function defaultCrop(w: number, h: number): PhotoCrop {
  const s = Math.min(w, h);
  return { x: (w - s) / 2 / w, y: ((h - s) * 0.25) / h, size: 1 };
}

/** Поправить обрезку, чтобы квадрат не выходил за края фото */
export function clampCrop(crop: PhotoCrop, w: number, h: number): PhotoCrop {
  const size = Math.min(1, Math.max(0.05, crop.size));
  const sidePx = size * Math.min(w, h);
  const maxX = 1 - sidePx / w;
  const maxY = 1 - sidePx / h;
  return {
    size,
    x: Math.min(Math.max(0, crop.x), Math.max(0, maxX)),
    y: Math.min(Math.max(0, crop.y), Math.max(0, maxY)),
  };
}

/**
 * Где нарисовать всё фото, чтобы выбранный квадрат лёг ровно в круг диаметром d
 * (с началом в 0,0). Возвращает координаты и размер для <image>.
 */
export function avatarGeometry(photo: Pick<PersonPhoto, 'w' | 'h' | 'crop'>, d: number) {
  const crop = clampCrop(photo.crop ?? defaultCrop(photo.w, photo.h), photo.w, photo.h);
  const sidePx = crop.size * Math.min(photo.w, photo.h);
  const s = d / sidePx;
  return { x: -crop.x * photo.w * s, y: -crop.y * photo.h * s, width: photo.w * s, height: photo.h * s };
}
