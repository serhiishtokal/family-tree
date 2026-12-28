import { all, index, node, parse, put, serialize, unref, v, type GedNode } from '../core/gedcom';
import type { Library, Tree } from '../core/library';
import { importGedcom } from '../studio/gedcom/import';
import { exportGedcom } from '../studio/gedcom/export';
import { fromGedcomDate, toGedcomDate } from '../studio/gedcom/dates';
import { compressImage, clampCrop } from '../studio/file/images';
import type { MediaStore } from '../studio/file/format';
import { randomId } from '../studio/model/ids';
import type { PersonPhoto, TreeData } from '../studio/model/types';

interface PhotoSource {
  link: GedNode;
  photo: PersonPhoto;
}
export interface Projection {
  original: Tree;
  baseline: TreeData;
  photos: Map<string, PhotoSource>;
}

// The archive owns original GEDCOM records and binary files. Studio works on a projection.
export async function project(original: Tree, db: Library) {
  const { tree, report } = importGedcom(new TextEncoder().encode(original.ged), 'archive.ged');
  const source = index(parse(original.ged));
  const people = new Map(Object.values(tree.people).map((p) => [p.gedcom?.xref, p]));
  const families = new Map(Object.values(tree.families).map((f) => [f.gedcom?.xref, f]));
  if (
    report.badLines ||
    source.people.some((p) => !people.has(p.id)) ||
    source.families.some((f) => !families.has(f.id))
  ) {
    throw Error(
      'Some record IDs cannot be mapped safely. Your archive is unchanged. Check the source GEDCOM before opening Studio.',
    );
  }
  tree.name = original.name;
  tree.rootPersonId = people.get(original.home)?.id ?? tree.rootPersonId;
  // Some sources describe a link only on the person. Honor both directions.
  for (const f of source.family.values()) {
    const family = families.get(f.id)!;
    family.partners = f.parents.map((id) => people.get(id)!.id);
    family.children = f.kids.map((id) => {
      const child = people.get(id)!.id;
      return family.children.find((k) => k.id === child) ?? { id: child, relation: 'birth' };
    });
  }
  const media: Record<string, Uint8Array> = {};
  const photos = new Map<string, PhotoSource>();
  let skipped = 0;
  for (const record of source.people) {
    const person = people.get(record.id)!;
    if (v(record, '_FT_LIVING') === 'Y' && !person.death) person.living = true;
    const ignored = all(record, '_FT_IGNORE').map((n) => mapIssue(n.val, (id) => people.get(id)?.id));
    if (ignored.length) person.ignoredChecks = ignored;
    for (const link of all(record, 'OBJE')) {
      const obj = source.byId.get(unref(link.val)) ?? link;
      const ref = v(obj, 'FILE');
      if (!Object.hasOwn(db.pics, ref)) continue;
      const binary = db.binaries[db.pics[ref]];
      if (!binary) continue;
      try {
        const { bytes, photo, originalWidth, originalHeight } = await compressImage(
          new Blob([binary.bytes], { type: binary.type }),
        );
        const caption = v(link, 'TITL') || v(obj, 'TITL');
        if (caption) photo.caption = caption;
        const date = v(link, '_FT_DATE');
        if (date) photo.date = fromGedcomDate(date);
        const coords = v(link, '_FT_CROP').split(' ').map(Number);
        if (coords.length === 3 && coords.every(Number.isFinite))
          photo.crop = clampCrop({ x: coords[0], y: coords[1], size: coords[2] }, photo.w, photo.h);
        else {
          const [x, y, right, bottom] = (v(link, '_POSITION') || v(obj, '_POSITION')).split(' ').map(Number);
          if (right > x && bottom > y && right <= originalWidth && bottom <= originalHeight) {
            const side = Math.min(Math.max(right - x, bottom - y) * 1.12, originalWidth, originalHeight);
            photo.crop = clampCrop(
              {
                x: (x + right - side) / 2 / originalWidth,
                y: (y + bottom - side) / 2 / originalHeight,
                size: side / Math.min(originalWidth, originalHeight),
              },
              photo.w,
              photo.h,
            );
          }
        }
        photos.set(photo.id, { link, photo: structuredClone(photo) });
        media[photo.id] = bytes;
        const list = (person.photos ??= []);
        if (v(link, '_PERSONALPHOTO') === 'Y' || v(link, '_PRIM') === 'Y') list.unshift(photo);
        else list.push(photo);
      } catch {
        skipped++;
      }
    }
  }
  return { tree, media, skipped, projection: { original, baseline: tree, photos } satisfies Projection };
}

function mapIssue(key: string, resolve: (id: string) => string | undefined) {
  const colon = key.indexOf(':');
  if (colon < 0) return key;
  return (
    key.slice(0, colon + 1) +
    key
      .slice(colon + 1)
      .split(',')
      .map((id) => resolve(id) ?? id)
      .sort()
      .join(',')
  );
}

function asRecords(tree: TreeData) {
  const { bytes } = exportGedcom(
    tree,
    {},
    {
      version: '5.5.1',
      hideLiving: false,
      includePhotos: false,
      appVersion: typeof __APP_VERSION__ === 'undefined' ? 'dev' : __APP_VERSION__,
    },
  );
  return parse(new TextDecoder().decode(bytes));
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Compare the two projections, never the source against a normalized export.
// Leave untouched fields, extensions, citations and unknown record types exactly as supplied.
function patch(original: GedNode, before: GedNode, after: GedNode) {
  const tags = new Set([...before.c, ...after.c].map((n) => n.t));
  const output = { ...original, c: original.c.slice() };
  for (const tag of tags) {
    const old = all(before, tag),
      next = all(after, tag);
    if (same(old, next)) continue;
    const existing = all(original, tag);
    const updated = next.map((n, i) => {
      const prior = existing.find((x) => x.val === n.val) ?? existing[i];
      if (!prior) return n;
      if (['FAMS', 'FAMC', 'WIFE', 'HUSB', 'CHIL'].includes(tag) && prior.val !== n.val) return n;
      const extra = prior.c.filter(
        (c) =>
          ![...n.c, ...(old[i]?.c ?? [])].some((item) => item.t === c.t) && !['CONT', 'CONC'].includes(c.t),
      );
      return { ...n, c: [...n.c, ...extra] };
    });
    output.c = output.c.filter((n) => n.t !== tag).concat(updated);
  }
  return output;
}

function photoNode(photo: PersonPhoto, primary: boolean, db: Library, media: MediaStore, from?: PhotoSource) {
  const o = from ? structuredClone(from.link) : node('OBJE');
  if (!from) {
    const bytes = media[photo.id];
    if (!bytes) throw Error('Missing Studio photograph. The archive has not changed.');
    const key = randomId('img'),
      file = key + '.' + photo.mime.split('/')[1];
    db.binaries[key] = { type: photo.mime, bytes: new Uint8Array(bytes) };
    db.pics[file] = key;
    put(o, 'FILE', file);
    put(o, 'FORM', photo.mime.slice(6));
  }
  put(o, '_PRIM', '');
  put(o, '_PERSONALPHOTO', primary ? 'Y' : '');
  if (!from || photo.caption !== from.photo.caption) put(o, 'TITL', photo.caption ?? '');
  if (photo.crop) put(o, '_FT_CROP', [photo.crop.x, photo.crop.y, photo.crop.size].join(' '));
  const date = toGedcomDate(photo.date);
  put(o, '_FT_DATE', date.value ?? date.phrase ?? '');
  return o;
}

export function toArchive(db: Library, updated: TreeData, media: MediaStore, link?: Projection) {
  const library = { ...db, pics: { ...db.pics }, binaries: { ...db.binaries } };
  const original = link?.original;
  const raw = original ? parse(original.ged) : [];
  const before = link ? index(asRecords(link.baseline)) : undefined;
  const used = new Set(raw.map((n) => n.id));
  const tree = structuredClone(updated);
  // A merged tree can reuse an existing xref. Keep the local owner of each ID.
  for (const item of [...Object.values(tree.people), ...Object.values(tree.families)]) {
    const existing = link?.baseline.people[item.id] ?? link?.baseline.families[item.id];
    let ref = existing?.gedcom?.xref;
    if (!ref) {
      ref = item.gedcom?.xref;
      while (!ref || used.has(ref)) ref = randomId('names' in item ? 'I' : 'F');
    }
    used.add(ref);
    item.gedcom = { ...item.gedcom, xref: ref };
  }
  const generated = asRecords(tree);
  const current = index(generated);
  const output: GedNode[] = [];
  const emitted = new Set<string>();
  for (const n of raw) {
    if (n.t === 'TRLR') continue;
    const old = before?.byId.get(n.id);
    if (!old || !['INDI', 'FAM'].includes(n.t)) {
      output.push(n);
      if (n.id) emitted.add(n.id);
      continue;
    }
    const next = current.byId.get(n.id);
    if (next) {
      output.push(patch(n, old, next));
      emitted.add(n.id);
    }
  }
  for (const n of generated) {
    if (n.t === 'TRLR' || (original && n.t === 'HEAD') || emitted.has(n.id)) continue;
    if (original && !n.id) continue;
    output.push(n);
  }
  output.push(node('TRLR'));
  const byId = index(output).byId;
  for (const p of Object.values(tree.people)) {
    const item = byId.get(p.gedcom!.xref!)!;
    const old = link?.baseline.people[p.id];
    if (old?.living !== p.living) put(item, '_FT_LIVING', p.living ? 'Y' : '');
    if (!same(old?.ignoredChecks, p.ignoredChecks)) {
      item.c = item.c.filter((n) => n.t !== '_FT_IGNORE');
      for (const issue of p.ignoredChecks ?? [])
        item.c.push(
          node(
            '_FT_IGNORE',
            mapIssue(issue, (id) => tree.people[id]?.gedcom?.xref),
          ),
        );
    }
    if (!same(old?.photos, p.photos)) {
      const managed = new Set(
        (old?.photos ?? [])
          .map((ph) => link?.photos.get(ph.id)?.link)
          .filter(Boolean)
          .map((n) => JSON.stringify(n)),
      );
      item.c = item.c.filter((n) => n.t !== 'OBJE' || !managed.has(JSON.stringify(n)));
      for (const [i, photo] of (p.photos ?? []).entries())
        item.c.push(photoNode(photo, i === 0, library, media, link?.photos.get(photo.id)));
    }
  }
  const ged = serialize(output);
  const info = index(parse(ged));
  const originalMissing = original ? index(raw).missing : 0;
  if (info.missing > originalMissing)
    throw Error('A family link could not be preserved. Review the links before applying changes.');
  const attachments = (original?.attachments ?? []).filter((a) => info.origin.has(a.person));
  const copy = !original || attachments.length !== original.attachments.length;
  const key = copy ? randomId('archive') : original.key;
  const result = {
    key,
    name: tree.name.trim() || 'Family',
    ged,
    attachments,
    home: tree.people[tree.rootPersonId ?? '']?.gedcom?.xref ?? info.people[0]?.id ?? '',
  };
  library.trees = copy ? [...db.trees, result] : db.trees.map((t) => (t.key === key ? result : t));
  library.active = key;
  return { library, copy };
}
