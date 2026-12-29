import { describe, expect, it } from 'vitest';
import { createBigTree, createDemoTree } from '../model/demo';
import { addPerson, createTree, linkChild, linkPartners } from '../model/ops';
import type { TreeData } from '../model/types';
import { lineage, lineageLines } from './lineage';
import { layoutAll } from './treeLayout';
import { CARD_H, CARD_W, WHOLE_ROW, type ChartLayout } from './types';

// «Всё древо» (1.8): все люди на одной схеме.

const demo = createDemoTree('Демо');
const idOf = (tree: TreeData, name: string) => {
  const p = Object.values(tree.people).find((x) => `${x.names.given} ${x.names.surname}`.startsWith(name));
  if (!p) throw new Error(`нет человека: ${name}`);
  return p.id;
};

/** Никакие две карточки не пересекаются */
function expectNoOverlaps(layout: ChartLayout) {
  const cs = [...layout.cards].sort((a, b) => a.x - b.x);
  for (let i = 0; i < cs.length; i++) {
    for (let j = i + 1; j < cs.length && cs[j]!.x < cs[i]!.x + CARD_W - 0.001; j++) {
      const a = cs[i]!;
      const b = cs[j]!;
      const overlapY = a.y < b.y + CARD_H - 0.001 && b.y < a.y + CARD_H - 0.001;
      expect(overlapY, `наложение: ${a.key} и ${b.key}`).toBe(false);
    }
  }
}

/** Каждый человек нарисован ровно одной «настоящей» (не пунктирной) карточкой */
function expectEveryoneOnce(tree: TreeData, layout: ChartLayout) {
  const solid = new Map<string, number>();
  for (const c of layout.cards) if (!c.duplicate) solid.set(c.personId, (solid.get(c.personId) ?? 0) + 1);
  for (const id of Object.keys(tree.people)) {
    expect(solid.get(id), `${tree.people[id]!.names.given} ${tree.people[id]!.names.surname}`).toBe(1);
  }
}

describe('всё древо', () => {
  it('на демо-семье — все люди по одному разу, без наложений', () => {
    const l = layoutAll(demo, idOf(demo, 'Алексей'));
    expectNoOverlaps(l);
    expectEveryoneOnce(demo, l);
  });

  it('от любого человека в центре — тот же набор людей', () => {
    for (const p of Object.values(demo.people)) {
      const l = layoutAll(demo, p.id);
      expectNoOverlaps(l);
      expectEveryoneOnce(demo, l);
    }
  });

  it('поколения на своих строках: ребёнок ниже родителя на одну строку', () => {
    const l = layoutAll(demo, idOf(demo, 'Алексей'));
    const y = (name: string) => l.cards.find((c) => c.personId === idOf(demo, name) && !c.duplicate)!.y;
    expect(y('Сергей') - y('Иван')).toBe(WHOLE_ROW);
    expect(y('Алексей') - y('Сергей')).toBe(WHOLE_ROW);
  });

  it('несвязанные семьи в одном файле тоже видны', () => {
    let t = createTree('Две семьи');
    const a = addPerson(t, { sex: 'M', names: { given: 'Аз' } });
    const b = addPerson(a.tree, { sex: 'F', names: { given: 'Буки' } });
    const c = addPerson(b.tree, { sex: 'M', names: { given: 'Веди' } });
    t = linkPartners(c.tree, a.id, b.id).tree;
    t = linkChild(t, a.id, c.id).tree;
    const d = addPerson(t, { sex: 'M', names: { given: 'Глаголь' } });
    t = d.tree;
    const l = layoutAll(t, a.id);
    expectNoOverlaps(l);
    expectEveryoneOnce(t, l);
  });

  it('пустое древо — пустая схема', () => {
    expect(layoutAll(createTree('Пусто'), 'нет').cards).toHaveLength(0);
  });

  it('горизонтально — без наложений', () => {
    const l = layoutAll(demo, idOf(demo, 'Алексей'), true);
    expectNoOverlaps(l);
    expect(l.cards.every((c) => c.dir === 'h')).toBe(true);
  });

  it('большое древо считается быстро', () => {
    const big = createBigTree(6, 3);
    const start = performance.now();
    const l = layoutAll(big, Object.keys(big.people)[0]!);
    expect(performance.now() - start).toBeLessThan(2000);
    expectEveryoneOnce(big, l);
  });
});

describe('whole tree alignment', () => {
  function unevenBranches() {
    const tree = createTree('Test');
    function family(id: string, partners: string[], kids: string[]) {
      for (const key of [...partners, ...kids]) {
        tree.people[key] = { id: key, names: { given: key }, sex: 'U' };
      }
      tree.families[id] = {
        id,
        status: 'married',
        partners,
        children: kids.map((id) => ({ id, relation: 'birth' })),
      };
    }
    family('parents', ['father', 'mother'], ['selected', 'sibling']);
    for (const side of ['father', 'mother']) {
      const relatives = Array.from({ length: side === 'father' ? 8 : 3 }, (_, i) => side + i);
      family(side, [side + 'A', side + 'B'], [side, ...relatives]);
      for (const id of relatives) {
        family(id, [id, id + 'partner'], [id + 'a', id + 'b', id + 'c']);
        family(id + 'other', [id + 'X', id + 'Y'], [id + 'partner', id + 'neighbour']);
      }
    }
    return tree;
  }

  it.each([false, true])(
    'keeps both ancestral branches close despite large in-law families (horizontal = %s)',
    (horizontal) => {
      const tree = unevenBranches();
      const chart = layoutAll(tree, 'selected', horizontal);
      expectNoOverlaps(chart);
      expectEveryoneOnce(tree, chart);
      const family = ['selected', 'father', 'mother', 'fatherA', 'fatherB', 'motherA', 'motherB'];
      const positions = chart.cards
        .filter((c) => family.includes(c.personId))
        .map((c) => (horizontal ? c.y : c.x));
      const width = horizontal ? CARD_H : CARD_W;
      expect(positions).toHaveLength(7);
      expect(Math.max(...positions) - Math.min(...positions) + width).toBeLessThan(6 * width);
      const links = chart.lines.filter((l) => l.childId);
      expect(links).toHaveLength(Object.values(tree.families).reduce((n, f) => n + f.children.length, 0));
      for (const link of links) {
        const child = chart.cards.find((c) => c.personId === link.childId)!;
        const end = link.points.at(-1)!;
        expect(end[0]).toBeCloseTo(child.x + (horizontal ? 0 : CARD_W / 2));
        expect(end[1]).toBeCloseTo(child.y + (horizontal ? CARD_H / 2 : 0));
      }
    },
  );

  it.each([false, true])(
    'groups a distant selection around its own branch while keeping the selected row fixed (horizontal = %s)',
    (horizontal) => {
      const tree = unevenBranches();
      const overview = layoutAll(tree, 'selected', horizontal);
      const axis = horizontal ? 1 : 0;
      const width = horizontal ? CARD_H : CARD_W;
      const x = (c: ChartLayout['cards'][number]) => horizontal ? c.y : c.x;
      const y = (c: ChartLayout['cards'][number]) => horizontal ? c.x : c.y;
      for (const id of ['mother2', 'mother2b', 'motherA']) {
        const trace = lineage(tree, id);
        const chart = layoutAll(tree, 'selected', horizontal, trace);
        expectEveryoneOnce(tree, chart);
        expectNoOverlaps(chart);
        const row = y(overview.cards.find((c) => c.personId === id)!);
        const positions = (layout: ChartLayout) => layout.cards.filter((c) => y(c) === row).map(x);
        expect(positions(chart)).toEqual(positions(overview));
        const links = lineageLines(chart, trace).filter((l) => l.childId);
        expect(links.length).toBeGreaterThan(0);
        for (const link of links) {
          const joint = link.lead![0][axis];
          const child = chart.cards.find((c) => c.personId === link.childId)!;
          expect(link.points[0][axis]).toBeCloseTo(x(child) + width / 2);
          expect(Math.abs(joint - link.points[0][axis])).toBeLessThan(4 * width);
        }
      }
      expect(layoutAll(tree, 'selected', horizontal)).toEqual(overview);
    },
  );

  it('leaves a compact branch in place when selected', () => {
    const parent = addPerson(createTree('Test'), { sex: 'F', names: { given: 'Parent' } });
    const child = addPerson(parent.tree, { sex: 'U', names: { given: 'Child' } });
    const tree = linkChild(child.tree, parent.id, child.id).tree;
    const chart = layoutAll(tree, parent.id);
    expect(layoutAll(tree, parent.id, false, lineage(tree, child.id))).toEqual(chart);
  });

  it('keeps separate lanes for unrelated families and space above missing parent buttons', () => {
    const tree = unevenBranches();
    const chart = layoutAll(tree, 'selected');
    const horizontal = chart.lines.filter((l) => !l.familyId && l.points[0][1] === l.points[1][1]);
    expect(horizontal.length).toBeGreaterThan(1);
    for (const [i, line] of horizontal.entries()) {
      const [[a, y], [b]] = line.points;
      const next = chart.cards.filter((c) => c.y > y).map((c) => c.y - y);
      expect(Math.min(...next)).toBeGreaterThan(40);
      for (const other of horizontal.slice(i + 1)) {
        const [[c, y2], [d]] = other.points;
        if (y === y2) expect(b < c || d < a).toBe(true);
      }
    }
  });

  it('retains the reference-card layout for relatives with conflicting generation ranks', () => {
    const tree = unevenBranches();
    // Two members of the same generation have partners from different generations.
    tree.families.cross = {
      id: 'cross',
      status: 'partners',
      partners: ['sibling', 'mother0partner'],
      children: [],
    };
    const chart = layoutAll(tree, 'selected');
    expectEveryoneOnce(tree, chart);
    expectNoOverlaps(chart);
    expect(chart.cards.some((c) => c.duplicate)).toBe(true);
  });
});
