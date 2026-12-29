import { describe, expect, it } from 'vitest';
import { layout as classicLayout } from '../../visualization/layout';
import { createTree } from '../model/ops';
import type { TreeData } from '../model/types';
import { ancestry, ancestryLines } from './ancestry';
import { layoutButterfly } from './butterflyLayout';
import { layoutAll, layoutAncestors, layoutDescendants, layoutFamily } from './treeLayout';
import { CARD_H, CARD_W, type ChartLayout } from './types';

function fixture() {
  const tree = createTree('Test');
  const family = (id: string, partners: string[], kids: string[]) => {
    for (const person of [...partners, ...kids]) {
      tree.people[person] = { id: person, sex: 'U', names: { given: person } };
    }
    tree.families[id] = {
      id,
      partners,
      status: 'married',
      children: kids.map((id) => ({ id, relation: 'birth' })),
    };
  };
  family('parents', ['A', 'B'], ['child', 'sibling']);
  family('left', ['C', 'D'], ['A', 'uncle']);
  family('right', ['E', 'F'], ['B']);
  family('older', ['G'], ['D']);
  family('other', ['A', 'X'], ['half']);
  family('younger', ['child', 'partner'], ['baby']);
  return tree;
}

const drops = (tree: TreeData, layout: ChartLayout, id: string) =>
  ancestryLines(layout, ancestry(tree, id)).filter((l) => l.childId);

describe('ancestry on selection', () => {
  it('stops at both pairs of grandparents and excludes other partners, siblings and descendants', () => {
    const tree = fixture();
    const trace = ancestry(tree, 'child');
    expect(trace.people).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F']));
    expect(trace.connects('child', 'A')).toBe(true);
    expect(trace.connects('D', 'G')).toBe(false);
    expect(trace.includes('parents', 'sibling')).toBe(false);
    expect(trace.includes('other')).toBe(false);
    expect(ancestry(tree).people.size).toBe(0);
    expect(ancestry(tree, 'G').people.size).toBe(0);
  });

  it('keeps the correct endpoints through branch merging, rotation and mirrored butterfly wings', () => {
    const tree = fixture();
    for (const chart of [
      layoutAll(tree, 'child'),
      layoutAll(tree, 'child', true),
      layoutAncestors(tree, 'child', 4),
      layoutFamily(tree, 'child', 4, 3),
      layoutFamily(tree, 'child', 4, 3, true),
      layoutButterfly(tree, 'A', 3, 3),
      classicLayout(tree, 'child', true),
    ]) {
      const connections = drops(tree, chart, 'child');
      expect(connections.map((l) => l.childId).sort()).toEqual(['A', 'B', 'child']);
      for (const line of connections) {
        const card = chart.cards.find((c) => c.personId === line.childId && !c.duplicate)!;
        const end = line.points.at(-1)!;
        expect(end[0]).toBeCloseTo(card.x + (card.dir === 'hr' ? CARD_W : card.dir === 'h' ? 0 : CARD_W / 2));
        expect(end[1]).toBeCloseTo(card.y + (card.dir ? CARD_H / 2 : 0));
      }
    }
  });

  it('highlights only the selected half of a shared sibling line and leaves the other drop untouched', () => {
    const tree = fixture();
    for (const chart of [
      layoutDescendants(tree, 'A', 2),
      layoutDescendants(tree, 'A', 2, true),
      layoutFamily(tree, 'sibling', 2, 1),
      classicLayout(tree, 'child', false),
    ]) {
      const lines = ancestryLines(chart, ancestry(tree, 'child'));
      const drop = lines.find((l) => l.childId === 'child')!;
      expect(drop.lead).toHaveLength(1);
      expect(lines.find((l) => l.key === drop.key + '-join')?.points).toEqual([
        ...drop.lead!,
        drop.points[0],
      ]);
      expect(lines.some((l) => l.childId === 'sibling' || l.familyId === 'other')).toBe(false);
    }
  });

  it('follows a half-sibling to the shared parent without crossing to the other partner', () => {
    const tree = fixture();
    const chart = layoutFamily(tree, 'child', 3, 1);
    const trace = ancestry(tree, 'half');
    const lines = ancestryLines(chart, trace);
    const common = chart.cards.find((c) => c.personId === 'A')!;
    expect(lines.find((l) => l.childId === 'half')?.lead?.[0]).toEqual([
      common.x + CARD_W / 2,
      common.y + CARD_H / 2,
    ]);
    expect(lines.some((l) => l.familyId === 'parents' || l.familyId === 'right')).toBe(false);
  });

  it('traces an only parent and keeps a non-birth link dashed', () => {
    const tree = fixture();
    tree.families.older.children[0].relation = 'adopted';
    const chart = layoutAll(tree, 'D');
    const trace = ancestry(tree, 'D');
    expect(trace.people).toEqual(new Set(['G']));
    expect(ancestryLines(chart, trace).find((l) => l.childId === 'D')?.dashed).toBe(true);
  });
});
