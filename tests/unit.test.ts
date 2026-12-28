import { availableParents } from '../src/core/parents';
import { count, setArchiveLanguage, translateError } from '../src/core/language';
import { parseFuzzyDate, formatFuzzyDate } from '../src/studio/model/dates';
import { bloodTermUk } from '../src/studio/model/kinshipTerms';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { emptyLibrary, type Library } from '../src/core/library';
import { parse, index, serialize, v, put } from '../src/core/gedcom';
import {
  state,
  historyStack,
  change,
  editable,
  undoChange,
  flush,
  switchTree,
  openTree,
  rec,
} from '../src/core/session';
import { read, write } from '../src/formats/archive';
import { archiveName, archiveSuffix } from '../src/formats/names';
import { project, toArchive } from '../src/integration/exchange';
import { layout } from '../src/visualization/layout';

function sample(): Library {
  const ged = [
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
  const db = emptyLibrary();
  db.trees = [{ name: 'One', key: 'one', ged, attachments: [], home: 'I1' }];
  db.active = 'one';
  return db;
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
  it('accepts old extensions and international names', () => {
    for (const name of [
      'Example',
      'Example.familytree',
      'Example.FAMILYTREE',
      'Example.zip',
      'Example.family.zip',
    ])
      expect(archiveName(name)).toBe('Example.familytree');
    expect(archiveName('Árbol.2026.familytree')).toBe('Árbol.2026.familytree');
    expect(archiveSuffix.test('Example.familytree.txt')).toBe(false);
  });
});
describe('archive', () => {
  it('round-trips two trees, same-name attachments and original images', async () => {
    const db = sample();
    const inside = new Uint8Array(
      await new JSZip().file('note.txt', 'Sample').generateAsync({ type: 'uint8array' }),
    );
    db.trees[0].attachments = ['a', 'b'].map((key) => ({
      key,
      person: 'I1',
      name: 'Álbum.zip',
      bytes: inside,
    }));
    db.trees.push({ ...db.trees[0], key: 'two', name: 'Two' });
    db.binaries.image = { type: 'image/jpeg', bytes: new Uint8Array([0, 31, 255]) };
    db.pics['test.jpg'] = 'image';
    expect(await read(await write(db))).toEqual(db);
    await expect(read(inside)).rejects.toThrow(/familytree/);
  });
  it('rejects a damaged archive or unsupported format', async () => {
    const zip = await JSZip.loadAsync(await write(sample()));
    zip.remove('trees/one.ged');
    await expect(read(new Uint8Array(await zip.generateAsync({ type: 'uint8array' })))).rejects.toThrow(
      /entry/,
    );
    zip.file('manifest.json', '{"format":"family-archive","version":900}');
    await expect(read(new Uint8Array(await zip.generateAsync({ type: 'uint8array' })))).rejects.toThrow(
      /version/,
    );
  });
  it('preserves genealogy and unknown tags when changing a name in Studio', async () => {
    const db = sample(),
      source = db.trees[0];
    const { tree, media, projection } = await project(source, db);
    const updated = structuredClone(tree);
    updated.people[updated.rootPersonId!].names.given = 'New';
    const result = toArchive(db, updated, media, projection);
    const edited = result.library.trees[0].ged;
    expect(edited).toContain('1 NAME New /Example/');
    for (const line of [
      '2 _MARNM Test',
      '1 _CUSTOM Preserve',
      '2 SOUR @S1@',
      '1 CHIL @I2@',
      '2 NOTE Example',
    ])
      expect(edited).toContain(line);
    expect(index(parse(edited)).missing).toBe(0);
    expect(source.ged).toContain('Jamie');
  });
  it('keeps the original tree when an edit would detach a document', async () => {
    const db = sample(),
      t = db.trees[0];
    t.attachments = [{ person: 'I2', name: 'file', key: 'a', bytes: new Uint8Array([1]) }];
    const { tree, media, projection } = await project(t, db);
    const updated = structuredClone(tree);
    delete updated.people[Object.keys(tree.people).find((k) => k !== tree.rootPersonId)!];
    updated.families = {};
    const result = toArchive(db, updated, media, projection);
    expect(result.copy).toBe(true);
    expect(result.library.trees).toHaveLength(2);
    expect(result.library.trees[0].attachments).toEqual(t.attachments);
    expect(result.library.trees[1].attachments).toHaveLength(0);
  });
});
describe('records, edits and layout', () => {
  it('rejects duplicate IDs and invalid levels', () => {
    expect(() => parse('0 HEAD\n0 @I@ INDI\n0 @I@ INDI\n0 TRLR')).toThrow(/Duplicate/);
    expect(() => parse('0 HEAD\n2 DATE 1980\n0 TRLR')).toThrow(/structure/);
  });
  it('retains the original when an edit fails, shares unchanged nodes and can undo across trees', () => {
    const db = sample();
    historyStack.length = 0;
    switchTree(db.active, db);
    const original = rec('I1'),
      unchanged = rec('I2');
    expect(() =>
      change(() => {
        put(editable('I1'), 'SEX', 'F');
        throw Error('cancel');
      }),
    ).toThrow('cancel');
    expect(rec('I1')).toBe(original);
    change(() => put(editable('I1'), 'SEX', 'F'), false);
    expect(rec('I2')).toBe(unchanged);
    expect(state.tree.ged).not.toContain('1 SEX F');
    openTree({ ...db.trees[0], key: 'two' });
    expect(undoChange()).toBe(true);
    flush();
    expect(state.tree.ged).toContain('1 SEX F');
    expect(undoChange()).toBe(true);
    expect(v(rec('I1'), 'SEX')).toBe('');
  });
  it('lays out disconnected people, siblings and remarriages without card overlap', () => {
    const rows = sample().trees[0].ged.replace(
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
    const D = index(parse(serialize(parse(rows))));
    const { pos } = layout(D, 'I1', true);
    expect(pos.size).toBe(6);
    expect(pos.get('I2')!.y).toBeGreaterThan(pos.get('I1')!.y);
    for (const p of pos.values())
      for (const q of pos.values())
        if (p !== q && p.y === q.y) expect(Math.abs(p.x - q.x)).toBeGreaterThanOrEqual(218);
  });
});

describe('missing parents', () => {
  const tree = (ged: string) => index(parse(ged));
  const sampleGed = sample().trees[0].ged;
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
  it('uses the correct forms for counts and preserves identifiers', () => {
    setArchiveLanguage('uk');
    try {
      expect([1, 2, 5, 11, 21, 24].map((n) => count(n, 'person', 'people'))).toEqual([
        '1 особа',
        '2 особи',
        '5 осіб',
        '11 осіб',
        '21 особа',
        '24 особи',
      ]);
      expect(translateError('Duplicate record ID I23')).toBe('Повторюється номер запису I23');
    } finally {
      setArchiveLanguage('en');
    }
  });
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
