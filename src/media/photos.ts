import { tr } from '../core/language';
import { all, initials, unref, v, type GedNode, type MaybeNode } from '../core/gedcom';
import { state } from '../core/session';
import type { Photo } from '../core/library';
import { esc } from '../ui/dom';

export const media = (p: GedNode) => all(p, 'OBJE').map((o) => state.D.byId.get(unref(o.val)) || o);
export const mediaKey = (o: MaybeNode) => {
  const file = v(o, 'FILE');
  return Object.hasOwn(state.db.pics, file) ? state.db.pics[file] : null;
};
export function portrait(p: GedNode) {
  const photos = media(p);
  return (
    photos.find((o) => mediaKey(o) && (v(o, '_PERSONALPHOTO') === 'Y' || v(o, '_PRIM') === 'Y')) ||
    photos.find(mediaKey)
  );
}
const originals = new Map<string, string>();
export function photoBlob(photo: Photo) {
  return new Blob([photo.bytes], { type: photo.type });
}
export function imageURL(key: string) {
  if (!Object.hasOwn(state.db.binaries, key)) return '';
  if (!originals.has(key)) originals.set(key, URL.createObjectURL(photoBlob(state.db.binaries[key])));
  return originals.get(key)!;
}
export function profileImage(p: GedNode, large = false) {
  const key = mediaKey(portrait(p));
  const region = key && media(p).find((o) => mediaKey(o) === key && v(o, '_POSITION'));
  const position = region ? v(region, '_POSITION') : '';
  const crop = key
    ? all(p, 'OBJE').find((o) => mediaKey(state.D.byId.get(unref(o.val)) || o) === key && v(o, '_FT_CROP'))
    : null;
  const image = key
    ? '<img draggable="false" alt="" data-photo="' +
      esc(key) +
      '" data-crop="' +
      esc(v(crop, '_FT_CROP') || position) +
      '" data-fallback="' +
      esc(initials(p)) +
      '">'
    : esc(initials(p));
  return '<span class="avatar sex' + esc(v(p, 'SEX')) + (large ? ' large' : '') + '">' + image + '</span>';
}

const previews = new Map<string, Promise<string>>();
export function resetPhotos() {
  for (const url of originals.values()) URL.revokeObjectURL(url);
  originals.clear();
  for (const task of previews.values()) task.then(URL.revokeObjectURL, () => {});
  previews.clear();
}
async function thumbnail(photo: Photo, crop: string) {
  const bitmap = await createImageBitmap(photoBlob(photo));
  try {
    const { width: w, height: h } = bitmap;
    const [x, y, r, b] = crop.split(' ').map(Number);
    let size = Math.min(w, h),
      left = (w - size) / 2,
      top = (h - size) / 2;
    if (b === undefined && x >= 0 && y >= 0 && r > 0 && r <= 1) {
      size = r * Math.min(w, h);
      left = x * w;
      top = y * h;
    } else if (r > x && b > y && r <= w && b <= h) {
      size = Math.min(Math.max(r - x, b - y) * 1.12, w, h);
      left = Math.max(0, Math.min(w - size, (x + r - size) / 2));
      top = Math.max(0, Math.min(h - size, (y + b - size) / 2));
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(192, Math.ceil(size));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, left, top, size, size, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Thumbnail failed'))), 'image/webp', 0.88),
    );
    return URL.createObjectURL(blob);
  } finally {
    bitmap.close();
  }
}

// Start only when an avatar approaches the screen. Limit simultaneous full-resolution decodes.
const waiting = new Set<HTMLImageElement>();
let active = 0;
async function render(img: HTMLImageElement) {
  const { photo: key = '', crop = '' } = img.dataset;
  const ref = key + ':' + crop;
  const photo = state.db.binaries[key];
  if (!photo) return;
  try {
    if (!previews.has(ref)) previews.set(ref, thumbnail(photo, crop));
    const url = await previews.get(ref)!;
    if (img.isConnected) img.src = url;
  } catch {
    if (img.isConnected) {
      img.onerror = () => {
        if (img.parentElement) {
          img.parentElement.title = tr('Photo preview unavailable. The original is preserved.');
          img.parentElement.textContent = img.dataset.fallback || '?';
        }
      };
      img.src = imageURL(key);
    }
  }
}
function pump() {
  while (active < 3 && waiting.size) {
    const img = waiting.values().next().value!;
    waiting.delete(img);
    if (!img.isConnected) continue;
    active++;
    render(img).finally(() => {
      active--;
      pump();
    });
  }
}
export function watchPhotos() {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        waiting.add(entry.target as HTMLImageElement);
      }
      pump();
    },
    { rootMargin: '180px' },
  );
  new MutationObserver((records) => {
    for (const record of records)
      for (const group of [record.addedNodes, record.removedNodes]) {
        for (const node of group) {
          if (!(node instanceof HTMLElement)) continue;
          for (const img of node.querySelectorAll<HTMLImageElement>('img[data-photo]')) {
            if (img.isConnected && !img.src) observer.observe(img);
            else {
              observer.unobserve(img);
              waiting.delete(img);
            }
          }
        }
      }
  }).observe(document.body, { subtree: true, childList: true });
}
