import JSZip from 'jszip';
import { TREE_FORMAT_VERSION, type TreeData } from '../app/model/types';
import { filesOf, treesOf, type FamilyArchive, type MediaStore } from '../app/model/archive';
import { LoadError, normalizeTree } from '../app/model/validate';

const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id) && !(id in Object.prototype);

function check(value: unknown): asserts value {
  if (!value) throw new LoadError('corrupt');
}

export async function pack(archive: FamilyArchive, media: MediaStore) {
  const zip = new JSZip();
  const ids = new Set<string>();
  // Shared portraits can have different crops, captions and GEDCOM file paths.
  // Keep the identities of the references, but write the original bytes once.
  const stored = new Map<Uint8Array, string>();
  const aliases: Record<string, string> = Object.create(null);
  check(validId(archive.id));
  for (const tree of treesOf(archive)) {
    check(tree.version === TREE_FORMAT_VERSION && validId(tree.id) && !ids.has(tree.id));
    ids.add(tree.id);
    zip.file('trees/' + tree.id + '.json', JSON.stringify(tree), { compression: 'DEFLATE' });
    for (const [id, path] of filesOf(tree)) {
      check(validId(id) && Object.hasOwn(media, id));
      const existing = stored.get(media[id]);
      if (existing) {
        if (existing !== id) aliases[id] = existing;
        continue;
      }
      stored.set(media[id], id);
      zip.file(path, media[id], { compression: 'STORE' });
    }
  }
  zip.file(
    'manifest.json',
    JSON.stringify({
      format: 'family-archive',
      version: TREE_FORMAT_VERSION,
      id: archive.id,
      updatedAt: archive.updatedAt,
      active: archive.active.id,
      trees: [...ids],
      aliases,
    }),
  );
  return zip.generateAsync({ type: 'uint8array' });
}

export async function unpack(bytes: Uint8Array) {
  try {
    const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
    const entry = (path: string) => {
      const file = zip.file(path);
      check(file && file.unsafeOriginalName === path);
      return file;
    };
    if (!zip.file('manifest.json')) throw new LoadError('notArchive');
    const parse = async (path: string) =>
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await entry(path).async('uint8array')));
    const manifest = await parse('manifest.json');
    if (manifest.format !== 'family-archive') throw new LoadError('notArchive');
    check(Number.isInteger(manifest.version));
    if (manifest.version > TREE_FORMAT_VERSION) throw new LoadError('tooNew');
    if (manifest.version !== TREE_FORMAT_VERSION) throw new LoadError('unsupportedVersion');
    check(
      validId(manifest.id) &&
        Array.isArray(manifest.trees) &&
        typeof manifest.updatedAt === 'string' &&
        manifest.trees.includes(manifest.active),
    );
    const trees = new Map<string, TreeData>();
    const media: Record<string, Uint8Array> = Object.create(null);
    const paths = new Map<string, string>();
    for (const id of manifest.trees) {
      check(validId(id) && !trees.has(id));
      const raw = await parse('trees/' + id + '.json');
      check(
        raw.id === id &&
          raw.people &&
          typeof raw.people === 'object' &&
          !Array.isArray(raw.people) &&
          raw.families &&
          typeof raw.families === 'object' &&
          !Array.isArray(raw.families),
      );
      const { tree, warnings } = normalizeTree(raw);
      // Reject a damaged backup instead of silently resaving a smaller tree.
      check(!warnings.length && Object.keys(raw.people).length === Object.keys(tree.people).length);
      check(Object.keys(raw.families).length === Object.keys(tree.families).length);
      for (const family of Object.values(tree.families)) {
        const original = raw.families[family.id];
        check(
          original.id === family.id &&
            original.children?.length === family.children.length &&
            original.partners?.length === family.partners.length,
        );
      }
      for (const p of Object.values(tree.people)) {
        const original = raw.people[p.id];
        check(
          original.id === p.id &&
            (original.events?.length ?? 0) === (p.events?.length ?? 0) &&
            (original.photos?.length ?? 0) === (p.photos?.length ?? 0) &&
            (original.attachments?.length ?? 0) === (p.attachments?.length ?? 0),
        );
      }
      trees.set(id, tree);
      for (const [key, path] of filesOf(tree)) {
        check(validId(key) && (!paths.has(key) || paths.get(key) === path));
        paths.set(key, path);
      }
    }
    for (const [key, path] of paths) {
      if (!Object.hasOwn(manifest.aliases ?? {}, key)) media[key] = await entry(path).async('uint8array');
    }
    for (const [key, target] of Object.entries(manifest.aliases ?? {})) {
      check(paths.has(key) && validId(target) && Object.hasOwn(media, target) && !Object.hasOwn(media, key));
      media[key] = media[target];
    }
    const active = trees.get(manifest.active)!;
    trees.delete(active.id);
    const archive: FamilyArchive = {
      id: manifest.id,
      updatedAt: manifest.updatedAt,
      active,
      others: [...trees.values()],
    };
    return { archive, media };
  } catch (error) {
    if (error instanceof LoadError) throw error;
    throw new LoadError('corrupt');
  }
}
