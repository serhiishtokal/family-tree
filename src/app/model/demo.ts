import { buildSampleFamily } from './example';
import { createTree } from './ops';
import type { PersonId, Sex, TreeData } from './types';

// Test-only fixture for the existing genealogy, grammar and layout assertions.
export function createDemoTree(name: string) {
  return buildSampleFamily(name, {
    oleksii: ['Алексей', 'Демидов', 'Сергеевич'],
    petro: ['Пётр', 'Демидов'],
    hanna: ['Анна', 'Демидова'],
    hryhorii: ['Григорий', 'Соколов'],
    mariia: ['Мария', 'Соколова'],
    fedir: ['Фёдор', 'Каримов'],
    zoria: ['Зоя', 'Каримова'],
    mykola: ['Николай', 'Белов'],
    olhaShevchuk: ['Ольга', 'Белова'],
    ivan: ['Иван', 'Демидов', 'Петрович'],
    valentyna: ['Валентина', 'Орлова'],
    olena: ['Елена', 'Демидова', 'Григорьевна'],
    taras: ['Тимур', 'Каримов', 'Фёдорович'],
    nina: ['Нина', 'Каримова', 'Николаевна'],
    viktor: ['Виктор', 'Демидов', 'Иванович'],
    serhii: ['Сергей', 'Демидов', 'Иванович'],
    tetiana: ['Татьяна', 'Ковалёва', 'Ивановна'],
    andrii: ['Андрей', 'Ковалёв'],
    halyna: ['Гульнара', 'Демидова', 'Тимуровна'],
    roman: ['Рустам', 'Каримов', 'Тимурович'],
    liliia: ['Лола', 'Каримова'],
    olha: ['Ольга', 'Лебедева', 'Сергеевна'],
    iryna: ['Ирина', 'Демидова', 'Сергеевна'],
    maksym: ['Максим', 'Демидов', 'Сергеевич'],
    dmytro: ['Дмитрий', 'Ковалёв', 'Андреевич'],
    bohdan: ['Азиз', 'Каримов', 'Рустамович'],
    kira: ['Кира', 'Новикова'],
    maryna: ['Марина', 'Демидова'],
    pavlo: ['Павел', 'Лебедев'],
    artem: ['Артём', 'Демидов', 'Алексеевич'],
    sofiia: ['София', 'Демидова', 'Алексеевна'],
    daryna: ['Дарья', 'Лебедева', 'Павловна'],
    poltava: 'Тула',
    cherkasy: 'Орёл',
    lviv: 'Бухара',
    kyiv: 'Ташкент',
    vinnytsia: 'Самарканд',
    blacksmith: 'Кузнец',
    radio: 'Рядовой, связист',
    cemetery: 'Городское кладбище',
    college: 'Механический техникум',
    engineer: 'Инженер на заводе',
    serviceAward: 'Медаль «Ветеран труда»',
    service: 'Срочная служба',
    polytechnic: 'Политехнический институт',
    civilEngineer: 'Инженер-строитель',
    music: 'Учитель музыки',
    award: 'Почётная грамота',
    university: 'Университет, факультет информатики',
    programmer: 'Программист',
  });
}

/**
 * Большое выдуманное древо для проверки скорости: от одной пары,
 * у каждого `childrenPer` детей и супруг. generations=7, childrenPer=3 → ≈6500 человек.
 */
export function createBigTree(generations: number, childrenPer: number): TreeData {
  // Собираем объекты напрямую: через ops каждое добавление копирует всё древо — слишком долго
  const tree = createTree('Big');
  const people: TreeData['people'] = {};
  const families: TreeData['families'] = {};
  let counter = 0;
  const add = (sex: Sex, year: number): PersonId => {
    const id = `P${++counter}`;
    people[id] = {
      id,
      sex,
      names: { given: `Имя${counter}`, surname: 'Тестов' },
      birth: { date: { date: { y: year } } },
    };
    return id;
  };
  const root = add('M', 1800);
  let level = [root];
  for (let g = 1; g < generations; g++) {
    const next: PersonId[] = [];
    for (const p of level) {
      const spouse = add(people[p]!.sex === 'M' ? 'F' : 'M', 1800 + (g - 1) * 25);
      const fid = `F${counter}`;
      const children = Array.from({ length: childrenPer }, (_, i) =>
        add(i % 2 ? 'F' : 'M', 1800 + g * 25 + i),
      );
      families[fid] = {
        id: fid,
        partners: [p, spouse],
        status: 'married',
        children: children.map((id) => ({ id, relation: 'birth' })),
      };
      next.push(...children);
    }
    level = next;
  }
  return { ...tree, people, families, rootPersonId: root };
}
