import { importGedcom } from '../src/app/gedcom/import';
import { parentKinds } from '../src/app/model/parents';
import { parseFuzzyDate, formatFuzzyDate } from '../src/app/model/dates';
import { bloodTermUk } from '../src/app/model/kinshipTerms';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { newArchive } from '../src/app/model/archive';
import { parseLines, pointer } from '../src/app/gedcom/lines';
import { addTree, apply, closeSession, getState, openSession, redo, undo } from '../src/app/state/store';
import { createTree, updatePerson, removePerson, updateFamily } from '../src/app/model/ops';
import { exportGedcom } from '../src/app/gedcom/export';
import { extractBranch, mergePersonData } from '../src/app/model/merge';
import { mergeTrees } from '../src/app/model/mergeTrees';
import { prepareMedia } from '../src/app/model/mergeRecords';
import { sourcesOf } from '../src/app/model/sources';
import { archiveName, archiveSuffix } from '../src/formats/names';
import { serializeArchive, deserializeArchive } from '../src/app/file/format';
import { layout } from '../src/visualization/layout';

const sampleGed = [
  '0 HEAD',
  '1 CHAR UTF-8',
  '0 @I1@ INDI',
  '1 NAME Jamie /Example/',
  '2 _MARNM Test',
  '1 FAMS @F1@',
  '1 BIRT',
  '2 DATE ABT 1975',
  '2 SOUR @S1@',
  '1 _CUSTOM Preserve',
  '0 @I2@ INDI',
  '1 NAME Taylor /Example/',
  '1 FAMC @F1@',
  '0 @F1@ FAM',
  '1 WIFE @I1@',
  '1 CHIL @I2@',
  '1 MARR',
  '2 NOTE Example',
  '0 @S1@ SOUR',
  '1 TITL Book',
  '0 TRLR',
].join('\r\n');
function sample(ged = sampleGed) {
  return newArchive(importGedcom(new TextEncoder().encode(ged), 'One.ged').tree);
}
describe('release', () => {
  it('ships one app with no archive or external resources', () => {
    const text = readFileSync('FamilyTree.html', 'utf8').replaceAll('\r\n', '\n');
    expect(text === readFileSync('dist/FamilyTree.html', 'utf8')).toBe(true);
    expect(
      [...text.matchAll(/<script id="data" type="application\/octet-stream">([\s\S]*?)<\/script>/g)].map(
        (m) => m[1],
      ),
    ).toEqual(['']);
    expect(text.includes("connect-src 'none'")).toBe(true);
    expect(text.includes('Copyright (c) 2026 KinMap contributors')).toBe(true);
    expect(/<script[^>]+\bsrc=|<link\b[^>]+href=/i.test(text)).toBe(false);
  });
  it('normalizes the native extension and preserves international names', () => {
    for (const name of ['Example', 'Example.familytree', 'Example.FAMILYTREE'])
      expect(archiveName(name)).toBe('Example.familytree');
    expect(archiveName('Árbol.2026.familytree')).toBe('Árbol.2026.familytree');
    for (const suffix of ['.familytree.txt', '.family.zip', '.zip', '.kinmap'])
      expect(archiveSuffix.test('Example' + suffix)).toBe(false);
  });
});
describe('archive', () => {
  it('round-trips two trees, same-name attachments and original images', async () => {
    const archive = sample();
    const inside = await new JSZip().file('note.txt', 'Sample').generateAsync({ type: 'uint8array' });
    const person = archive.active.people[archive.active.rootPersonId!];
    person.attachments = ['file1', 'file2'].map((id) => ({ id, name: 'Álbum.zip' }));
    const photo = { id: 'photo1', mime: 'image/jpeg', w: 1, h: 1 };
    person.photos = [photo];
    const other = sample().active;
    other.people[other.rootPersonId!].photos = [{ ...photo, id: 'photo2' }];
    archive.others = [other];
    const image = new Uint8Array([0, 31, 255]);
    const media = { photo1: image, photo2: image, file1: inside, file2: inside };
    const packed = await serializeArchive(archive, null, media);
    const loaded = await deserializeArchive(packed);
    expect(loaded.archive).toEqual(archive);
    expect(loaded.media).toEqual(media);
    expect(loaded.media.photo1).toBe(loaded.media.photo2);
    expect(loaded.media.file1).toBe(loaded.media.file2);
    await expect(deserializeArchive(inside)).rejects.toMatchObject({ code: 'notArchive' });
  });
  it('rejects damaged archives and all other schema versions', async () => {
    const archive = sample();
    const zip = await JSZip.loadAsync(await serializeArchive(archive, null, {}));
    const read = async () => deserializeArchive(await zip.generateAsync({ type: 'uint8array' }));
    const path = 'trees/' + archive.active.id + '.json';
    zip.file(path, JSON.stringify({ ...archive.active, version: 1 }));
    await expect(read()).rejects.toMatchObject({ code: 'unsupportedVersion' });
    zip.remove(path);
    await expect(read()).rejects.toMatchObject({ code: 'corrupt' });
    for (const version of [1, 900]) {
      zip.file('manifest.json', JSON.stringify({ format: 'family-archive', version }));
      await expect(read()).rejects.toMatchObject({ code: version === 1 ? 'unsupportedVersion' : 'tooNew' });
    }
  });
  it('preserves genealogy and unknown tags when changing a name', async () => {
    const archive = sample(),
      media = {};
    const tree = archive.active;
    const updated = updatePerson(tree, tree.rootPersonId!, (p) => ({
      ...p,
      names: { ...p.names, given: 'New' },
    }));
    const result = await deserializeArchive(
      await serializeArchive({ ...archive, active: updated }, null, media),
    );
    const saved = result.archive.active;
    expect(sourcesOf(saved).get('S1')?.citations).toHaveLength(1);
    const edited = new TextDecoder().decode(
      exportGedcom(saved, media, {
        appVersion: 'test',
        version: '5.5.1',
        hideLiving: false,
        includePhotos: false,
      }).bytes,
    );
    expect(edited).toContain('1 NAME New /Example/');
    for (const line of [
      '2 _MARNM Test',
      '1 _CUSTOM Preserve',
      '2 SOUR @S1@',
      '1 CHIL @I2@',
      '2 NOTE Example',
    ])
      expect(edited).toContain(line);
    const { records, badLines } = parseLines(edited);
    expect(badLines).toEqual([]);
    const ids = new Set(records.map((r) => r.xref));
    for (const node of records.flatMap((r) => r.children ?? [])) {
      if (pointer(node.value)) expect(ids.has(pointer(node.value))).toBe(true);
    }
    expect(tree.people[tree.rootPersonId!].names.given).toBe('Jamie');
  });
  it('restores deleted attachments through undo', async () => {
    const archive = sample(),
      tree = archive.active,
      media = { file1: new Uint8Array([1]) };
    const id = Object.values(tree.people).find((p) => p.gedcom?.xref === 'I2')!.id;
    tree.people[id].attachments = [{ name: 'file', id: 'file1' }];
    await openSession({ archive, media, key: null, syncedWithFile: true });
    apply((tr) => removePerson(tr, id));
    expect(getState().session!.history.present.active.people[id]).toBeUndefined();
    undo();
    const doc = getState().session!.history.present;
    const back = await deserializeArchive(await serializeArchive(doc, null, media));
    expect(back.media[back.archive.active.people[id].attachments![0].id]).toEqual(new Uint8Array([1]));
    expect(tree.people[id].attachments).toHaveLength(1);
    closeSession();
  });
});
describe('records, edits and layout', () => {
  it('rejects duplicate GEDCOM IDs and reports skipped levels', () => {
    expect(() => sample(sampleGed.replace('I2@ INDI', 'I1@ INDI'))).toThrow('notGedcom');
    expect(parseLines('0 HEAD\n2 DATE 1980\n0 TRLR').badLines).toEqual([2]);
  });
  it('keeps a single undo and redo history across trees', async () => {
    const archive = sample();
    const tree = archive.active;
    await openSession({ archive, key: null, syncedWithFile: true });
    apply((tr) => updatePerson(tr, tr.rootPersonId!, (p) => ({ ...p, sex: 'F' })));
    addTree(createTree('Two'));
    const current = () => getState().session!.history.present;
    expect(current().others[0].people[tree.rootPersonId!].sex).toBe('F');
    undo();
    expect(current().active.id).toBe(tree.id);
    undo();
    expect(current().active.people[tree.rootPersonId!].sex).toBe('U');
    redo();
    redo();
    expect(current().active.name).toBe('Two');
    closeSession();
  });
  it('lays out disconnected people, siblings and remarriages without card overlap', () => {
    const rows = sampleGed.replace(
      '0 TRLR',
      [
        '0 @I3@ INDI',
        '0 @I4@ INDI',
        '0 @I5@ INDI',
        '0 @I6@ INDI',
        '0 @F2@ FAM',
        '1 WIFE @I1@',
        '1 HUSB @I3@',
        '1 CHIL @I4@',
        '0 @F3@ FAM',
        '1 CHIL @I5@',
        '1 CHIL @I6@',
        '0 TRLR',
      ].join('\n'),
    );
    const tree = importGedcom(new TextEncoder().encode(rows), 'sample.ged').tree;
    const { cards } = layout(tree, tree.rootPersonId!, true);
    expect(cards).toHaveLength(6);
    expect(cards.filter((c) => c.y > cards[0].y).length).toBeGreaterThan(0);
    for (const p of cards)
      for (const q of cards)
        if (p !== q && p.y === q.y) expect(Math.abs(p.x - q.x)).toBeGreaterThanOrEqual(180);
  });
});

describe('missing parents', () => {
  const tree = (ged: string) => importGedcom(new TextEncoder().encode(ged), 'sample.ged').tree;
  const availableParents = (data: ReturnType<typeof tree>, xref: string) =>
    parentKinds(data, Object.values(data.people).find((p) => p.gedcom?.xref === xref)!.id);
  it('distinguishes an empty family, one recorded role, and two parents', () => {
    const data = tree(sampleGed);
    expect(availableParents(data, 'I1')).toEqual(['father', 'mother']);
    expect(availableParents(data, 'I2')).toEqual(['father']);
    const both = tree(sampleGed.replace('0 @F1@ FAM', '0 @I3@ INDI\n0 @F1@ FAM\n1 HUSB @I3@'));
    expect(availableParents(both, 'I2')).toEqual([]);
  });
  it('withholds shortcuts for unresolved references and ambiguous parent families', () => {
    for (const ged of [
      sampleGed.replace('1 WIFE @I1@', '1 WIFE @I5@'),
      sampleGed.replace('1 FAMC @F1@', '1 FAMC @F5@'),
      sampleGed.replace('0 TRLR', '0 @F2@ FAM\n1 CHIL @I2@\n0 TRLR'),
    ])
      expect(availableParents(tree(ged), 'I2')).toEqual([]);
  });
});
describe('Ukrainian display', () => {
  it('parses month names and round-trips fuzzy dates', () => {
    expect(parseFuzzyDate('12 березня 1950')).toEqual({ date: { y: 1950, m: 3, d: 12 } });
    for (const date of ['близько 1940', 'після 1980', 'до 1891', 'між 1901 і 1911']) {
      expect(formatFuzzyDate(parseFuzzyDate(date), 'uk')).toBe(date);
      expect(parseFuzzyDate(date)?.date).toBeDefined();
    }
  });
  it('names close family relationships', () => {
    expect(bloodTermUk(1, 0, 'F')).toBe('мати');
    expect(bloodTermUk(2, 2, 'M')).toBe('двоюрідний брат');
    expect(bloodTermUk(0, 3, 'F')).toBe('правнучка');
  });
});

describe('archive integrity', () => {
  it('keeps citations attached to the right source when two merged trees both use S1', async () => {
    const first = sample();
    const second = sample(sampleGed.replace('1 TITL Book', '1 TITL Register')).active;
    const base = first.active;
    const { tree } = mergeTrees(base, second, new Map([[second.rootPersonId!, base.rootPersonId!]]));
    const buffer = await serializeArchive({ ...first, active: tree }, null, {});
    const { archive } = await deserializeArchive(buffer);
    const all = [...sourcesOf(archive.active).values()];
    expect(all.map((s) => s.name)).toEqual(['Book', 'Register']);
    for (const source of all) expect(source.citations.map((c) => c.personId)).toEqual([base.rootPersonId]);
    expect([...sourcesOf(second).keys()]).toEqual(['S1']);
    const ged = exportGedcom(
      archive.active,
      {},
      { appVersion: 'test', version: '7.0', hideLiving: false, includePhotos: false },
    );
    expect(
      [...sourcesOf(importGedcom(ged.bytes, 'export.ged').tree).values()].map((s) => s.citations.length),
    ).toEqual([1, 1]);
  });
  it('separates colliding attachment IDs without corrupting existing bytes or importing unrelated files', async () => {
    const archive = sample();
    const tree = archive.active;
    const id = tree.rootPersonId!;
    tree.people[id].attachments = [{ name: 'file', id: 'file1' }];
    const existing = { file1: new Uint8Array([1]) };
    const incoming = { file1: new Uint8Array([2]), file2: new Uint8Array([3]) };
    const result = prepareMedia(existing, tree, incoming);
    const file = result.tree.people[id].attachments![0];
    expect(file.id).not.toEqual('file1');
    expect(Object.keys(result.media)).toEqual([file.id]);
    expect(result.media[file.id]).toEqual(incoming.file1);
    expect(existing.file1[0]).toBe(1);
    expect(tree.people[id].attachments![0].id).toBe('file1');
  });
  it('removes imported family and person records, source material and attachments from a branch', async () => {
    const archive = sample(sampleGed.replace('1 WIFE', '1 _CUSTOM OTHER_PERSON\n1 WIFE'));
    archive.active.people[archive.active.rootPersonId!].attachments = [{ name: 'file', id: 'file1' }];
    const branch = extractBranch(archive.active, archive.active.rootPersonId!, 'descendants', true, 'Branch');
    expect(Object.keys(branch.families)).toHaveLength(1);
    expect(JSON.stringify(branch)).not.toMatch(/OTHER_PERSON|gedcom|attachments|Book/);
  });
  it('keeps source records when a tree has no remaining people', async () => {
    const archive = sample();
    for (const id of Object.keys(archive.active.people)) archive.active = removePerson(archive.active, id);
    const saved = await deserializeArchive(await serializeArchive(archive, null, {}));
    expect(sourcesOf(saved.archive.active).get('S1')?.name).toBe('Book');
  });
  it('exports edited contacts once and still retains the original import record in the archive', async () => {
    const tree = sample(
      sampleGed.replace('1 BIRT', '1 EMAIL original@example.invalid\n1 RESI\n2 ADDR Original\n1 BIRT'),
    ).active;
    const person = tree.people[tree.rootPersonId!];
    expect(person.address).toBe('Original');
    const edited = updatePerson(tree, person.id, (p) => ({ ...p, address: 'Updated', email: undefined }));
    const ged = exportGedcom(
      edited,
      {},
      { appVersion: 'test', version: '5.5.1', hideLiving: false, includePhotos: false },
    );
    const text = new TextDecoder().decode(ged.bytes);
    expect(text).not.toMatch(/Original|EMAIL/);
    expect(text.match(/1 RESI/g)).toHaveLength(1);
    expect(JSON.stringify(person.gedcom?.record)).toContain('Original');
  });
});

describe('native archives and exchange files', () => {
  it('rejects a previous encrypted file without requesting a password', async () => {
    await expect(deserializeArchive(new TextEncoder().encode('KINMAP-ENC invalid'))).rejects.toMatchObject({
      code: 'corrupt',
    });
  });
  it('retains the baptism and burial events used to estimate a lifespan', () => {
    const archive = sample(
      '0 HEAD\n0 @I1@ INDI\n1 BAPM\n2 DATE 1910\n1 BURI\n2 PLAC Example\n2 DATE 1980\n0 TRLR',
    );
    const person = archive.active.people[archive.active.rootPersonId!];
    expect(person.birth?.date?.q).toBe('before');
    expect(person.death?.date?.q).toBe('before');
    expect(person.events?.map((e) => e.type)).toEqual(['baptism', 'burial']);
    expect(person.events?.[1].place).toBe('Example');
  });
  it('refuses to open an archive that silently drops a family member', async () => {
    const archive = sample();
    const zip = await JSZip.loadAsync(await serializeArchive(archive, null, {}));
    const tree = archive.active;
    const family = Object.values(tree.families)[0];
    family.children.push({ ...family.children[0] });
    zip.file('trees/' + tree.id + '.json', JSON.stringify(tree));
    await expect(deserializeArchive(await zip.generateAsync({ type: 'uint8array' }))).rejects.toMatchObject({
      code: 'corrupt',
    });
  });
});

describe('GEDCOM exchange integrity', () => {
  it('keeps a shared note referenced from a birth event', () => {
    const tree = sample(
      sampleGed
        .replace('2 SOUR @S1@', '2 NOTE @N1@\n2 SOUR @S1@')
        .replace('0 TRLR', '0 @N1@ NOTE Birth source\n0 TRLR'),
    ).active;
    const ged = exportGedcom(
      tree,
      {},
      { appVersion: 'test', version: '5.5.1', hideLiving: false, includePhotos: false },
    );
    const text = new TextDecoder().decode(ged.bytes);
    expect(text).toContain('2 NOTE @N1@');
    expect(text).toContain('0 @N1@ NOTE Birth source');
  });

  it.each(['5.5.1', '7.0'] as const)(
    'removes identifying titles and orphaned pointers in a redacted %s exchange file',
    async (version) => {
      const tree = sample(
        sampleGed
          .replace('1 BIRT', '1 DEAT Y\n1 BIRT')
          .replace('1 NAME Taylor /Example/', '1 NAME Private /Example/'),
      ).active;
      tree.name = 'Private family';
      const root = tree.people[tree.rootPersonId!];
      root.photos = [{ id: 'photo1', mime: 'image/jpeg', w: 1, h: 1 }];
      const file = exportGedcom(
        tree,
        { photo1: new Uint8Array([0, 5]) },
        { appVersion: 'test', version, hideLiving: true, includePhotos: true },
      );
      expect(file.fileStem).not.toContain('Private');
      const zip = await JSZip.loadAsync(file.bytes);
      expect(Object.keys(zip.files).join()).not.toContain('Private');
      const text = await zip.file(/\.ged$/)[0].async('string');
      expect(text).not.toMatch(/Private|@S1@|Book/);
      expect(text).toContain('Living /Example/');
      expect(text).toContain('Jamie /Example/');
      const { records } = parseLines(text);
      const refs = new Set(records.map((r) => r.xref));
      for (const [, value] of text.matchAll(/\d+ \w+ @([^@]+)@\r?$/gm)) expect(refs.has(value)).toBe(true);
    },
  );
});

describe('retaining intentional edits', () => {
  it('does not reintroduce a deleted marriage note when exporting after reopening', async () => {
    const archive = sample();
    const id = Object.keys(archive.active.families)[0];
    const edited = updateFamily(archive.active, id, (f) => ({ ...f, marriageNote: '' }));
    const saved = await deserializeArchive(await serializeArchive({ ...archive, active: edited }, null, {}));
    const ged = exportGedcom(
      saved.archive.active,
      {},
      { appVersion: 'test', version: '5.5.1', hideLiving: false, includePhotos: false },
    );
    expect(new TextDecoder().decode(ged.bytes)).not.toContain('2 NOTE Example');
  });
  it('retains alternate names and distinct event notes when merging records', () => {
    const tree = sample().active;
    const [first, second] = Object.values(tree.people);
    const merged = mergePersonData(
      {
        ...first,
        names: { ...first.names, variants: [{ lang: 'en', given: 'Sample' }] },
        events: [{ id: 'one', type: 'work', note: 'First source' }],
      },
      {
        ...second,
        names: {
          ...second.names,
          variants: [
            { lang: 'uk', given: 'Приклад' },
            { lang: 'en', surname: 'Example' },
          ],
        },
        events: [{ id: 'two', type: 'work', note: 'Other source' }],
      },
    );
    expect(merged.names.variants).toEqual([
      { lang: 'en', given: 'Sample', surname: 'Example' },
      { lang: 'uk', given: 'Приклад' },
    ]);
    expect(merged.events?.map((e) => e.note)).toEqual(['First source', 'Other source']);
  });
});
