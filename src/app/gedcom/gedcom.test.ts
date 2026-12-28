import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { formatFuzzyDate } from '../model/dates';
import { createDemoTree } from '../model/demo';
import { fullName, parentsOf, spousesOf } from '../model/queries';
import type { Person, TreeData } from '../model/types';
import { fromGedcomDate, toGedcomDate } from './dates';
import { decodeAnsel, decodeGedcom, detectEncoding } from './encoding';
import { exportGedcom, type ExportOptions } from './export';
import { importGedcom, importGedcomFile, looksLikeGedcom } from './import';
import { parseLines, writeNodes } from './lines';

// Synthetic examples distributed with KinMap.
const fixtures:Record<string,string>={
  "gedcom7.ged": "0 HEAD\n1 GEDC\n2 VERS 7.0\n1 SOUR SOMEAPP\n2 NAME Some Genealogy App\n1 SCHMA\n2 TAG _SKYPE http://example.com/skype\n0 @I1@ INDI\n1 NAME Anna /Fiction/\n2 GIVN Anna\n2 SURN Fiction\n1 SEX F\n1 BIRT\n2 DATE 7 JUL 1950\n2 PLAC Riga\n1 DEAT\n2 DATE\n3 PHRASE Sometime during the war\n1 SNOTE @N1@\n1 EXID 1234\n2 TYPE http://example.com/\n1 _SKYPE anna.fiction\n1 OBJE @O1@\n1 FAMS @F1@\n0 @I2@ INDI\n1 NAME Boris /Fiction/\n1 SEX M\n1 BIRT\n2 DATE JULIAN 12 MAR 1700\n1 FAMS @F1@\n0 @I3@ INDI\n1 NAME Clara /Fiction/\n1 SEX F\n1 FAMC @F1@\n2 PEDI FOSTER\n0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 CHIL @I3@\n0 @N1@ SNOTE Anna loved music.\n1 CONT She played the violin.\n0 @O1@ OBJE\n1 FILE media/anna.jpg\n2 FORM image/jpeg\n2 TITL Anna at 20\n0 TRLR\n",
  "gramps-like.ged": "0 HEAD\n1 SOUR Gramps\n2 VERS 5.2.3\n2 NAME Gramps\n1 DATE 1 NOV 2026\n2 TIME 14:22:05\n1 SUBM @SUBM@\n1 FILE family.ged\n1 COPR Copyright (c) 2026 Example\n1 GEDC\n2 VERS 5.5.1\n2 FORM LINEAGE-LINKED\n1 CHAR UTF-8\n0 @SUBM@ SUBM\n1 NAME Example Researcher\n0 @I0000@ INDI\n1 NAME John /Example/\n2 GIVN John\n2 SURN Example\n1 SEX M\n1 BIRT\n2 TYPE Birth of John Example\n2 DATE 12 MAR 1900\n2 PLAC Springfield\n1 DEAT\n2 DATE @#DJULIAN@ 1 JAN 1960\n1 BURI\n2 DATE 5 JAN 1960\n1 FAMS @F0000@\n1 NOTE @N0000@\n1 CHAN\n2 DATE 1 NOV 2026\n3 TIME 14:20:00\n0 @I0001@ INDI\n1 NAME Mary /Sample/\n1 SEX F\n1 BIRT\n2 DATE FROM 1902 TO 1903\n1 FAMS @F0000@\n0 @I0002@ INDI\n1 NAME Peter /Example/\n1 SEX M\n1 CHR\n2 DATE 2 APR 1925\n1 FAMC @F0000@\n1 ASSO @I0001@\n2 RELA Godmother\n0 @F0000@ FAM\n1 HUSB @I0000@\n1 WIFE @I0001@\n1 CHIL @I0002@\n1 MARR\n2 DATE INT 1924 (around the summer)\n0 @N0000@ NOTE This is a fictional note with a very long text that continues on the next lin\n1 CONC e because GEDCOM 5.5.1 limits line length.\n0 TRLR\n",
  "myheritage-like.ged": "0 HEAD\n1 SOUR MYHERITAGE\n2 NAME MyHeritage Family Tree Builder\n2 VERS 5.5.1\n1 DEST MYHERITAGE\n1 DATE 12 OCT 2026\n1 GEDC\n2 VERS 5.5.1\n2 FORM LINEAGE-LINKED\n1 CHAR UTF-8\n1 LANG Russian\n1 _PROJECT_GUID 0F1A2B3C4D5E6F\n0 @I1@ INDI\n1 _UPD 12 OCT 2026 10:00:00 GMT -0500\n1 NAME Михаил Андреевич /Вымыслов/\n2 GIVN Михаил Андреевич\n2 SURN Вымыслов\n1 SEX M\n1 BIRT\n2 DATE 5 JUN 1931\n2 PLAC Казань, Россия\n2 SOUR @S1@\n3 PAGE Запись № 117\n1 DEAT\n2 DATE BET 1990 AND 1995\n2 PLAC Москва, Россия\n1 OCCU Инженер-строитель\n1 NOTE @N1@\n1 RIN MH:I1\n1 _UID 6A2E7B1F0C9D4E5F8A7B6C5D4E3F2A1B\n1 OBJE\n2 FORM jpg\n2 FILE https://www.myheritage.com/photos/fake1.jpg\n2 TITL Портрет 1955 года\n1 FAMS @F1@\n0 @I2@ INDI\n1 NAME Вера Ивановна /Вымыслова/\n2 GIVN Вера Ивановна\n2 SURN Вымыслова\n1 NAME Вера Ивановна /Придуманова/\n2 TYPE maiden\n1 SEX F\n1 BIRT\n2 DATE ABT 1934\n1 DEAT Y\n1 FAMS @F1@\n0 @I3@ INDI\n1 NAME Андрей Михайлович /Вымыслов/\n1 SEX M\n1 BIRT\n2 DATE 14 FEB 1958\n2 PLAC Москва\n1 FAMC @F1@\n2 PEDI birth\n1 FAMS @F2@\n0 @I4@ INDI\n1 NAME Ольга /Вымыслова/\n1 SEX F\n1 BIRT\n2 DATE 1961\n1 FAMC @F1@\n2 PEDI adopted\n0 @I5@ INDI\n1 NAME Нина Петровна /Вымыслова/\n1 SEX F\n1 BIRT\n2 DATE 3 MAR 1960\n1 FAMS @F2@\n0 @I6@ INDI\n1 NAME Кирилл Андреевич /Вымыслов/\n1 SEX M\n1 BIRT\n2 DATE 1985\n1 FAMC @F2@\n0 @F1@ FAM\n1 HUSB @I1@\n1 WIFE @I2@\n1 CHIL @I3@\n1 CHIL @I4@\n1 MARR\n2 DATE 20 AUG 1955\n2 PLAC Казань\n2 NOTE Венчание в Петропавловском соборе\n1 RIN MH:F1\n1 _UID 1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6E\n0 @F2@ FAM\n1 HUSB @I3@\n1 WIFE @I5@\n1 CHIL @I6@\n1 MARR\n2 DATE 1983\n1 DIV\n2 DATE 1999\n0 @N1@ NOTE Михаил Андреевич строил мосты по всему Поволжью. После выхода на пенсию ра\n1 CONC ботал над книгой воспоминаний.\n1 CONT Книга так и не была издана.\n0 @S1@ SOUR\n1 TITL Метрическая книга, Казань, 1931\n1 AUTH Архив (выдуманный)\n1 _UID 5F4E3D2C1B0A\n0 TRLR\n"
};
const fixture=(name:string)=>strToU8(fixtures[name]);
const person = (tree: TreeData, given: string) => {
  const p = Object.values(tree.people).find((x) => x.names.given === given);
  if (!p) throw new Error(`нет ${given}`);
  return p;
};
const date = (p: Person | undefined, kind: 'birth' | 'death') => formatFuzzyDate(p?.[kind]?.date, 'ru');
const OPTS: ExportOptions = { version: '5.5.1', hideLiving: false, includePhotos: false, appVersion: 'test', currentYear: 2026 };

/** Перевод строки в Windows-1251 (только для теста) */
function cp1251(s: string): Uint8Array {
  return Uint8Array.from([...s].map((ch) => {
    const c = ch.charCodeAt(0);
    if (c < 0x80) return c;
    if (c >= 0x410 && c <= 0x44f) return c - 0x410 + 0xc0;
    if (ch === 'Ё') return 0xa8;
    if (ch === 'ё') return 0xb8;
    return 0x3f;
  }));
}

describe('строки GEDCOM', () => {
  it('уровни, ссылки, CONT и CONC', () => {
    const { records, badLines } = parseLines('0 @I1@ INDI\n1 NAME Ivan /Ivanov/\n1 NOTE Нача\n2 CONC ло\n2 CONT вторая строка\n1 BIRT\n2 DATE 1950\nмусор\n0 TRLR');
    expect(records).toHaveLength(2);
    const indi = records[0]!;
    expect(indi.xref).toBe('I1');
    expect(indi.children!.find((c) => c.tag === 'NOTE')!.value).toBe('Начало\nвторая строка');
    expect(indi.children!.find((c) => c.tag === 'BIRT')!.children![0]).toEqual({ tag: 'DATE', value: '1950' });
    expect(badLines).toEqual([8]);
  });

  it('длинный текст режется на строки ≤255 и собирается обратно', () => {
    const long = 'слово '.repeat(200).trim();
    const lines = writeNodes([{ tag: 'NOTE', value: long }], { allowConc: true, maxLine: 255 });
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(255);
    expect(parseLines(lines.join('\n')).records[0]!.value).toBe(long);
  });
});

describe('кодировки', () => {
  it('UTF-8 с BOM и без, UTF-16', () => {
    expect(detectEncoding(strToU8('\uFEFF0 HEAD'))).toBe('utf-8');
    const utf16 = new Uint8Array([0xff, 0xfe, ...[...'0 HEAD'].flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(decodeGedcom(utf16).text).toBe('0 HEAD');
  });

  it('Windows-1251, даже если в заголовке написано ANSI', () => {
    const bytes = cp1251('0 HEAD\n1 CHAR ANSI\n0 @I1@ INDI\n1 NAME Пётр Ильич /Чайкин/\n0 TRLR');
    expect(detectEncoding(bytes)).toBe('windows-1251');
    expect(decodeGedcom(bytes).text).toContain('Пётр Ильич /Чайкин/');
  });

  it('ANSEL: знак ударения идёт перед буквой', () => {
    // «José Müller»: 0xE2 — акут, 0xE8 — умлаут
    expect(decodeAnsel(new Uint8Array([0x4a, 0x6f, 0x73, 0xe2, 0x65, 0x20, 0x4d, 0xe8, 0x75, 0x6c, 0x6c, 0x65, 0x72]))).toBe('José Müller');
    expect(decodeAnsel(new Uint8Array([0xa1, 0xb1]))).toBe('Łł');
  });

  it('заголовок говорит ANSEL, а внутри UTF-8 — верим содержимому', () => {
    expect(detectEncoding(strToU8('0 HEAD\n1 CHAR ANSEL\n1 NOTE Ёлка'))).toBe('utf-8');
  });
});

describe('даты GEDCOM', () => {
  it.each([
    ['12 MAR 1950', '12.03.1950'],
    ['ABT 1950', 'ок. 1950'],
    ['EST 1950', 'ок. 1950'],
    ['CAL 1950', 'ок. 1950'],
    ['BEF 1920', 'до 1920'],
    ['AFT 1945', 'после 1945'],
    ['BET 1900 AND 1905', 'между 1900 и 1905'],
    ['FROM 1902 TO 1903', 'между 1902 и 1903'],
    ['INT 1924 (around the summer)', '1924'],
    ['@#DGREGORIAN@ 1 JAN 1900', '01.01.1900'],
    ['10 FEB 1700/01', '10.02.1701'],
    ['(во время войны)', 'во время войны'],
    ['@#DJULIAN@ 1 JAN 1960', '@#DJULIAN@ 1 JAN 1960'],
  ])('%s → %s', (g, ru) => {
    expect(formatFuzzyDate(fromGedcomDate(g), 'ru')).toBe(ru);
  });

  it('обратно', () => {
    expect(toGedcomDate(fromGedcomDate('BET 1900 AND 1905'))).toEqual({ value: 'BET 1900 AND 1905' });
    expect(toGedcomDate({ q: 'about', date: { y: 1950, m: 3 } })).toEqual({ value: 'ABT MAR 1950' });
    expect(toGedcomDate({ text: 'зимой' })).toEqual({ phrase: 'зимой' });
  });
});

describe('импорт: файл в стиле MyHeritage (5.5.1)', () => {
  const { tree, report } = importGedcomFile(fixture('myheritage-like.ged'), 'Семья.ged');
  const mikhail = person(tree, 'Михаил');

  it('люди, семьи, отчёт', () => {
    expect(tree.name).toBe('Семья');
    expect(report).toMatchObject({ version: '5.5.1', encoding: 'utf-8', source: 'MYHERITAGE', people: 6, families: 2, photosMissing: 1 });
    // Считаются поля верхнего уровня записей (третий _UID — внутри записи источника)
    expect(report.preserved).toMatchObject({ _UPD: 1, RIN: 2, _UID: 2, SOUR: 2 });
  });

  it('имя, отчество (из «Михаил Андреевич»), даты, место, профессия, примечание', () => {
    expect(mikhail.names).toEqual({ given: 'Михаил', patronymic: 'Андреевич', surname: 'Вымыслов' });
    expect(date(mikhail, 'birth')).toBe('05.06.1931');
    expect(mikhail.birth?.place).toBe('Казань, Россия');
    expect(date(mikhail, 'death')).toBe('между 1990 и 1995');
    expect(mikhail.occupation).toBe('Инженер-строитель');
    expect(mikhail.notes).toBe('Михаил Андреевич строил мосты по всему Поволжью. После выхода на пенсию работал над книгой воспоминаний.\nКнига так и не была издана.');
    // Ссылка на источник у рождения сохранена
    expect(mikhail.gedcom?.events?.BIRT?.[0]).toMatchObject({ tag: 'SOUR', value: '@S1@' });
  });

  it('девичья фамилия, «умерла» без даты, приёмная дочь, развод', () => {
    const vera = person(tree, 'Вера');
    expect(vera.names.birthSurname).toBe('Придуманова');
    expect(vera.living).toBe(false);
    const olga = person(tree, 'Ольга');
    expect(parentsOf(tree, olga.id).map((p) => p.relation)).toEqual(['adopted', 'adopted']);
    const andrey = person(tree, 'Андрей');
    expect(spousesOf(tree, andrey.id)[0]!.family.status).toBe('divorced');
  });
});

describe('импорт: Gramps (5.5.1) и GEDCOM 7.0', () => {
  it('Gramps: крещение вместо рождения, юлианская дата текстом, связи и SUBM сохранены', () => {
    const { tree, report } = importGedcomFile(fixture('gramps-like.ged'), 'family.ged');
    expect(report.people).toBe(3);
    expect(date(person(tree, 'Peter'), 'birth')).toBe('до 02.04.1925');
    expect(date(person(tree, 'John'), 'death')).toBe('@#DJULIAN@ 1 JAN 1960');
    expect(date(person(tree, 'Mary'), 'birth')).toBe('между 1902 и 1903');
    expect(person(tree, 'Peter').gedcom?.extra?.[0]).toMatchObject({ tag: 'ASSO' });
    expect(tree.gedcomRecords?.map((r) => r.tag)).toEqual(['SUBM']);
    expect(report.datesAsText).toBe(1);
  });

  it('7.0: SNOTE, PHRASE, опека, EXID и свои теги; фото из GEDZIP', () => {
    const ged = fixture('gedcom7.ged');
    const plain = importGedcomFile(ged, 'x.ged');
    const anna = person(plain.tree, 'Anna');
    expect(plain.report.version).toBe('7.0');
    expect(anna.notes).toBe('Anna loved music.\nShe played the violin.');
    expect(date(anna, 'death')).toBe('Sometime during the war');
    expect(anna.gedcom?.extra?.map((n) => n.tag)).toEqual(['EXID', '_SKYPE']);
    expect(parentsOf(plain.tree, person(plain.tree, 'Clara').id)[0]!.relation).toBe('foster');
    expect(plain.report.photosMissing).toBe(1);

    const gdz = zipSync({ 'gedcom.ged': ged, 'media/anna.jpg': new Uint8Array([1, 2, 3]) });
    const zipped = importGedcomFile(gdz, 'x.gdz');
    expect(zipped.photos).toEqual([{ personId: person(zipped.tree, 'Anna').id, bytes: new Uint8Array([1, 2, 3]), name: 'media/anna.jpg', caption: 'Anna at 20' }]);
  });

  it('файл в Windows-1251 из русской программы', () => {
    const bytes = cp1251('0 HEAD\n1 CHAR ANSI\n0 @I1@ INDI\n1 NAME Фёдор Кузьмич /Ёлкин/\n1 SEX M\n0 TRLR');
    const { tree, report } = importGedcom(bytes, 'old.ged');
    expect(report.encoding).toBe('windows-1251');
    expect(Object.values(tree.people)[0]!.names).toEqual({ given: 'Фёдор', patronymic: 'Кузьмич', surname: 'Ёлкин' });
  });

  it('распознавание GEDCOM', () => {
    expect(looksLikeGedcom(strToU8('0 HEAD\n'))).toBe(true);
    expect(looksLikeGedcom(strToU8('PK...'), 'a.gdz')).toBe(true);
    expect(looksLikeGedcom(strToU8('{"format":"kinmap"}'))).toBe(false);
  });
});

// ─── Туда и обратно ─────────────────────────────────────────────────────────

/** Сравнимый вид древа: люди по имени + даты + родители + супруги */
function snapshot(tree: TreeData) {
  const key = (p: Person) => `${fullName(p)}|${formatFuzzyDate(p.birth?.date, 'ru')}`;
  return Object.values(tree.people)
    .map((p) => ({
      who: key(p),
      sex: p.sex,
      birth: p.birth,
      death: p.death,
      birthSurname: p.names.birthSurname,
      occupation: p.occupation,
      notes: p.notes,
      parents: parentsOf(tree, p.id).map((x) => `${key(x.person)}:${x.relation}`).sort(),
      spouses: spousesOf(tree, p.id).map((x) => `${key(x.person)}:${x.family.status}:${formatFuzzyDate(x.family.marriage?.date, 'ru')}`).sort(),
    }))
    .sort((a, b) => a.who.localeCompare(b.who));
}

describe('экспорт → импорт: ничего не теряется', () => {
  const demo = createDemoTree('Демо');

  it.each(['5.5.1', '7.0'] as const)('демо-семья, GEDCOM %s', (version) => {
    const out = exportGedcom(demo, {}, { ...OPTS, version });
    expect(out.extension).toBe('ged');
    const text = strFromU8(out.bytes);
    if (version === '7.0') {
      expect(text).toContain('2 VERS 7.0');
      expect(text).not.toMatch(/ CONC /);
      expect(text).toContain('2 PEDI ADOPTED');
    } else {
      expect(text).toContain('1 CHAR UTF-8');
      expect(Math.max(...text.split('\r\n').map((l) => l.length))).toBeLessThanOrEqual(256);
    }
    const back = importGedcomFile(out.bytes, 'demo.ged').tree;
    expect(snapshot(back)).toEqual(snapshot(demo));
  });

  it('сохранённые поля и исходные идентификаторы возвращаются', () => {
    const first = importGedcomFile(fixture('myheritage-like.ged'), 'f.ged');
    const text = strFromU8(exportGedcom(first.tree, {}, OPTS).bytes);
    expect(text).toContain('0 @I1@ INDI');
    expect(text).toContain('1 _UID 6A2E7B1F0C9D4E5F8A7B6C5D4E3F2A1B');
    expect(text).toContain('0 @S1@ SOUR');
    expect(text).toContain('2 SOUR @S1@');
    expect(text).toContain('3 PAGE Запись № 117');
    const second = importGedcomFile(strToU8(text), 'f.ged');
    expect(snapshot(second.tree)).toEqual(snapshot(first.tree));
    expect(second.report.preserved).toEqual(first.report.preserved);
  });

  it('скрытие живых: имя «Living», без дат, мест, заметок и сохранённых полей', () => {
    const out = exportGedcom(demo, {}, { ...OPTS, hideLiving: true });
    const text = strFromU8(out.bytes);
    const back = importGedcomFile(out.bytes, 'p.ged').tree;
    const living = Object.values(back.people).filter((p) => p.names.given === 'Living');
    expect(out.livingHidden).toBe(living.length);
    expect(living.length).toBeGreaterThan(10);
    for (const p of living) {
      expect(p.birth).toBeUndefined();
      expect(p.names.patronymic).toBeUndefined();
    }
    // Связи и фамилии остались, умершие — полностью
    expect(text).toContain('Living /Демидов/');
    expect(text).not.toContain('Алексей');
    expect(text).not.toContain('Самарканд');
    expect(date(person(back, 'Пётр'), 'death')).toBe('1968');
  });

  it('фото: 5.5.1 — zip, 7.0 — gdz; при импорте фото возвращаются', () => {
    const base = createDemoTree('Ф');
    const id = Object.keys(base.people)[0]!;
    const tree = { ...base, people: { ...base.people, [id]: { ...base.people[id]!, photos: [{ id: 'phabc1', mime: 'image/webp', w: 2, h: 2, caption: 'Подпись' }] } } };
    const media = { phabc1: new Uint8Array([7, 7, 7]) };
    for (const version of ['5.5.1', '7.0'] as const) {
      const out = exportGedcom(tree, media, { ...OPTS, version, includePhotos: true });
      expect(out.extension).toBe(version === '7.0' ? 'gdz' : 'zip');
      expect(Object.keys(unzipSync(out.bytes))).toContain('photos/phabc1.webp');
      const back = importGedcomFile(out.bytes, `x.${out.extension}`);
      expect(back.photos).toHaveLength(1);
      expect(back.photos[0]).toMatchObject({ bytes: new Uint8Array([7, 7, 7]), caption: 'Подпись' });
    }
  });
});
