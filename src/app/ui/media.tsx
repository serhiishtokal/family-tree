import { useId } from 'react';
import type { MediaStore } from '../model/archive';
import { avatarGeometry, imageType } from '../file/images';
import type { Person, PersonPhoto } from '../model/types';
import { useApp } from '../state/store';

// The session owns the URLs. Never allocate or revoke browser resources in render.
const urlCache = new Map<Uint8Array, string>();
let previous: MediaStore | undefined;

export function syncPhotoUrls(media?: MediaStore) {
  if (media === previous) return;
  previous = media;
  const current = new Set(Object.values(media ?? {}));
  for (const [bytes, url] of urlCache) {
    if (!current.has(bytes)) {
      URL.revokeObjectURL(url);
      urlCache.delete(bytes);
    }
  }
  for (const bytes of current) {
    if (urlCache.has(bytes)) continue;
    const type = imageType(bytes);
    if (type) urlCache.set(bytes, URL.createObjectURL(new Blob([bytes as BlobPart], { type })));
  }
}

export const urlFor = (bytes: Uint8Array) => urlCache.get(bytes);

/** Адрес фото или undefined, если байтов нет */
export function usePhotoUrl(photo: PersonPhoto | undefined): string | undefined {
  const bytes = useApp((s) => (photo ? s.session?.media[photo.id] : undefined));
  return bytes && urlFor(bytes);
}

/** Инициалы для аватара без фото */
export function initials(person: Person): string {
  const n = person.names;
  return ((n.given?.[0] ?? '') + (n.surname?.[0] ?? '')).toUpperCase() || '?';
}

/** Круглый аватар для HTML-интерфейса (список людей, карточка) */
export function Avatar({ person, size }: { person: Person; size: number }) {
  const clipId = useId();
  const photo = person.photos?.[0];
  const url = usePhotoUrl(photo);
  const r = size / 2;
  return (
    <svg className={`avatar avatar-${person.sex}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <clipPath id={clipId}>
        <circle cx={r} cy={r} r={r} />
      </clipPath>
      {url && photo ? (
        <image href={url} {...avatarGeometry(photo, size)} clipPath={`url(#${clipId})`} preserveAspectRatio="none" />
      ) : (
        <>
          <circle cx={r} cy={r} r={r} className="avatar-bg" />
          <text x={r} y={r} dy="0.35em" textAnchor="middle" fontSize={size * 0.38} className="avatar-text">
            {initials(person)}
          </text>
        </>
      )}
    </svg>
  );
}
