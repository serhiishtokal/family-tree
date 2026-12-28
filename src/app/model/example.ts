import { parseFuzzyDate } from './dates';
import { addPerson, createTree, linkChild, linkPartners } from './ops';
import type {
  ChildRelation,
  FamilyId,
  PersonEvent,
  PersonEventType,
  PersonId,
  Sex,
  TreeData,
  UnionStatus,
} from './types';

// Both editions use one fictional family with the same five generations, dates and links.
type SampleName = [given: string, surname: string, patronymic?: string];
const english = {
  oleksii: ['Oleksii', 'Kovalenko'],
  petro: ['Petro', 'Kovalenko'],
  hanna: ['Hanna', 'Kovalenko'],
  hryhorii: ['Hryhorii', 'Bondar'],
  mariia: ['Mariia', 'Bondar'],
  fedir: ['Fedir', 'Melnyk'],
  zoria: ['Zoriana', 'Melnyk'],
  mykola: ['Mykola', 'Shevchuk'],
  olhaShevchuk: ['Olha', 'Shevchuk'],
  ivan: ['Ivan', 'Kovalenko'],
  valentyna: ['Valentyna', 'Koval'],
  olena: ['Olena', 'Kovalenko'],
  taras: ['Taras', 'Melnyk'],
  nina: ['Nina', 'Melnyk'],
  viktor: ['Viktor', 'Kovalenko'],
  serhii: ['Serhii', 'Kovalenko'],
  tetiana: ['Tetiana', 'Lysenko'],
  andrii: ['Andrii', 'Lysenko'],
  halyna: ['Halyna', 'Kovalenko'],
  roman: ['Roman', 'Melnyk'],
  liliia: ['Liliia', 'Melnyk'],
  olha: ['Olha', 'Tkachenko'],
  iryna: ['Iryna', 'Kovalenko'],
  maksym: ['Maksym', 'Kovalenko'],
  dmytro: ['Dmytro', 'Lysenko'],
  bohdan: ['Bohdan', 'Melnyk'],
  kira: ['Kira', 'Danyliuk'],
  maryna: ['Maryna', 'Kovalenko'],
  pavlo: ['Pavlo', 'Tkachenko'],
  artem: ['Artem', 'Kovalenko'],
  sofiia: ['Sofiia', 'Kovalenko'],
  daryna: ['Daryna', 'Tkachenko'],
  poltava: 'Poltava',
  cherkasy: 'Cherkasy',
  lviv: 'Lviv',
  kyiv: 'Kyiv',
  vinnytsia: 'Vinnytsia',
  blacksmith: 'Blacksmith',
  radio: 'Army radio operator',
  cemetery: 'City cemetery',
  college: 'Mechanical engineering college',
  engineer: 'Factory engineer',
  serviceAward: 'Long service award',
  service: 'Military service',
  polytechnic: 'Polytechnic institute',
  civilEngineer: 'Civil engineer',
  music: 'Music teacher',
  award: 'Certificate of merit',
  university: 'University, Department of Computer Science',
  programmer: 'Software developer',
} satisfies Record<string, SampleName | string>;

type ExampleText = { [K in keyof typeof english]: (typeof english)[K] extends string ? string : SampleName };
const ukrainian: ExampleText = {
  oleksii: ['Олексій', 'Коваленко', 'Сергійович'],
  petro: ['Петро', 'Коваленко'],
  hanna: ['Ганна', 'Коваленко'],
  hryhorii: ['Григорій', 'Бондар'],
  mariia: ['Марія', 'Бондар'],
  fedir: ['Федір', 'Мельник'],
  zoria: ['Зоряна', 'Мельник'],
  mykola: ['Микола', 'Шевчук'],
  olhaShevchuk: ['Ольга', 'Шевчук'],
  ivan: ['Іван', 'Коваленко', 'Петрович'],
  valentyna: ['Валентина', 'Коваль'],
  olena: ['Олена', 'Коваленко', 'Григорівна'],
  taras: ['Тарас', 'Мельник', 'Федорович'],
  nina: ['Ніна', 'Мельник', 'Миколаївна'],
  viktor: ['Віктор', 'Коваленко', 'Іванович'],
  serhii: ['Сергій', 'Коваленко', 'Іванович'],
  tetiana: ['Тетяна', 'Лисенко', 'Іванівна'],
  andrii: ['Андрій', 'Лисенко'],
  halyna: ['Галина', 'Коваленко', 'Тарасівна'],
  roman: ['Роман', 'Мельник', 'Тарасович'],
  liliia: ['Лілія', 'Мельник'],
  olha: ['Ольга', 'Ткаченко', 'Сергіївна'],
  iryna: ['Ірина', 'Коваленко', 'Сергіївна'],
  maksym: ['Максим', 'Коваленко', 'Сергійович'],
  dmytro: ['Дмитро', 'Лисенко', 'Андрійович'],
  bohdan: ['Богдан', 'Мельник', 'Романович'],
  kira: ['Кіра', 'Данилюк'],
  maryna: ['Марина', 'Коваленко'],
  pavlo: ['Павло', 'Ткаченко'],
  artem: ['Артем', 'Коваленко', 'Олексійович'],
  sofiia: ['Софія', 'Коваленко', 'Олексіївна'],
  daryna: ['Дарина', 'Ткаченко', 'Павлівна'],
  poltava: 'Полтава',
  cherkasy: 'Черкаси',
  lviv: 'Львів',
  kyiv: 'Київ',
  vinnytsia: 'Вінниця',
  blacksmith: 'Коваль',
  radio: 'Радист у війську',
  cemetery: 'Міське кладовище',
  college: 'Механічний технікум',
  engineer: 'Інженер на заводі',
  serviceAward: 'Відзнака за багаторічну працю',
  service: 'Строкова військова служба',
  polytechnic: 'Політехнічний інститут',
  civilEngineer: 'Інженер-будівельник',
  music: 'Вчителька музики',
  award: 'Почесна грамота',
  university: 'Університет, факультет комп’ютерних наук',
  programmer: 'Розробник програмного забезпечення',
};

export function createExample(language: string | undefined): TreeData {
  return language === 'uk'
    ? buildSampleFamily('Родина Коваленків (вигадана)', ukrainian)
    : buildSampleFamily('The Kovalenko family (fictional)', english);
}

export function buildSampleFamily(name: string, text: ExampleText): TreeData {
  let tree = createTree(name);

  const person = (
    [given, surname, patronymic]: SampleName,
    sex: Sex,
    born?: string,
    died?: string,
    place?: string,
  ): PersonId => {
    const r = addPerson(tree, {
      sex,
      names: { given, surname, patronymic },
      birth: born ? { date: parseFuzzyDate(born), place } : undefined,
      death: died ? { date: parseFuzzyDate(died) } : undefined,
    });
    tree = r.tree;
    return r.id;
  };
  const couple = (a: PersonId, b: PersonId, status: UnionStatus = 'married', married?: string): FamilyId => {
    const r = linkPartners(tree, a, b, status);
    tree = r.tree;
    if (married) {
      const f = tree.families[r.familyId]!;
      tree = {
        ...tree,
        families: { ...tree.families, [f.id]: { ...f, marriage: { date: parseFuzzyDate(married) } } },
      };
    }
    return r.familyId;
  };
  const kids = (
    family: FamilyId,
    parent: PersonId,
    children: PersonId[],
    relation: ChildRelation = 'birth',
  ) => {
    for (const c of children) tree = linkChild(tree, parent, c, { familyId: family, relation }).tree;
  };

  const oleksii = person(text.oleksii, 'M', '14.02.1985', undefined, text.vinnytsia);

  const petro = person(text.petro, 'M', '1900', '1968', text.poltava);
  const hanna = person(text.hanna, 'F', 'about 1903', '1980', text.poltava);
  const hryhorii = person(text.hryhorii, 'M', '1898', '1942', text.cherkasy);
  const mariia = person(text.mariia, 'F', '1901', '1975');
  const fedir = person(text.fedir, 'M', 'before 1905', '1970', text.lviv);
  const zoria = person(text.zoria, 'F', '1907', '1989', text.lviv);
  const mykola = person(text.mykola, 'M', '1902', '1961');
  const olhaShevchuk = person(text.olhaShevchuk, 'F', '1906', '1990');

  const ivan = person(text.ivan, 'M', '03.05.1925', '1999', text.poltava);
  const valentyna = person(text.valentyna, 'F', '1926', '2004');
  const olena = person(text.olena, 'F', '1928', '2010', text.cherkasy);
  const taras = person(text.taras, 'M', '1927', '2001', text.lviv);
  const nina = person(text.nina, 'F', '1930', '2015');

  const viktor = person(text.viktor, 'M', '1948', undefined, text.poltava);
  const serhii = person(text.serhii, 'M', '21.09.1952', undefined, text.kyiv);
  const tetiana = person(text.tetiana, 'F', '1955', undefined, text.kyiv);
  const andrii = person(text.andrii, 'M', '1953');
  const halyna = person(text.halyna, 'F', '1957', undefined, text.vinnytsia);
  const roman = person(text.roman, 'M', '1960', undefined, text.vinnytsia);
  const liliia = person(text.liliia, 'F', '1963');

  const olha = person(text.olha, 'F', '10.06.1988', undefined, text.kyiv);
  const iryna = person(text.iryna, 'F', '10.06.1988', undefined, text.kyiv);
  const maksym = person(text.maksym, 'M', '1995');
  const dmytro = person(text.dmytro, 'M', '1980');
  const bohdan = person(text.bohdan, 'M', '1990');
  const kira = person(text.kira, 'F', '1986');
  const maryna = person(text.maryna, 'F', '1987');
  const pavlo = person(text.pavlo, 'M', '1986');

  const artem = person(text.artem, 'M', '2012');
  const sofiia = person(text.sofiia, 'F', '2015');
  const daryna = person(text.daryna, 'F', '2014');

  kids(couple(petro, hanna, 'married', '1922'), petro, [ivan]);
  kids(couple(hryhorii, mariia, 'widowed'), hryhorii, [olena]);
  kids(couple(fedir, zoria), fedir, [taras]);
  kids(couple(mykola, olhaShevchuk), mykola, [nina]);

  kids(couple(ivan, valentyna, 'divorced', '1947'), ivan, [viktor]);
  kids(couple(ivan, olena, 'married', '1950'), ivan, [serhii, tetiana]);
  kids(couple(taras, nina, 'married', '1955'), taras, [halyna, roman]);

  const household = couple(serhii, halyna, 'married', '1983');
  kids(household, serhii, [oleksii, olha, iryna]);
  kids(household, serhii, [maksym], 'adopted');
  kids(couple(tetiana, andrii), tetiana, [dmytro]);
  kids(couple(roman, liliia), roman, [bohdan]);

  couple(oleksii, kira, 'divorced', '2007');
  kids(couple(oleksii, maryna, 'married', '2011'), oleksii, [artem, sofiia]);
  kids(couple(olha, pavlo, 'married', '2012'), olha, [daryna]);

  const events = (
    id: PersonId,
    list: [PersonEventType, string | undefined, string | undefined, string?][],
  ) => {
    const p = tree.people[id]!;
    const evs: PersonEvent[] = list.map(([type, date, place, title], i) => ({
      id: `demo-${id}-${i}`,
      type,
      ...(date && { date: parseFuzzyDate(date) }),
      ...(place && { place }),
      ...(title && { title }),
    }));
    tree = { ...tree, people: { ...tree.people, [id]: { ...p, events: evs } } };
  };
  events(petro, [
    ['work', '1920', text.poltava, text.blacksmith],
    ['military', 'between 1941 and 1945', undefined, text.radio],
    ['burial', '1968', text.poltava, text.cemetery],
  ]);
  events(ivan, [
    ['education', '1942', text.poltava, text.college],
    ['work', '1946', text.poltava, text.engineer],
    ['residence', '1951', text.kyiv],
    ['award', '1975', undefined, text.serviceAward],
    ['retirement', '1985', text.kyiv],
  ]);
  events(serhii, [
    ['military', 'between 1970 and 1972', undefined, text.service],
    ['graduation', '1977', text.kyiv, text.polytechnic],
    ['work', '1977', text.kyiv, text.civilEngineer],
    ['residence', '1984', text.vinnytsia],
  ]);
  events(halyna, [
    ['work', '1980', text.vinnytsia, text.music],
    ['award', '2005', undefined, text.award],
  ]);
  events(oleksii, [
    ['graduation', '2007', text.kyiv, text.university],
    ['work', '2008', text.kyiv, text.programmer],
  ]);

  return { ...tree, rootPersonId: oleksii };
}
