import { describe, expect, it } from 'vitest';
import { layout as classicLayout } from '../../visualization/layout';
import { createTree } from '../model/ops';
import type { TreeData } from '../model/types';
import { lineage, lineageLines, nearestAncestors } from './lineage';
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
  lineageLines(layout, lineage(tree, id)).filter((l) => l.childId);

describe('lineage on selection', () => {
  it('traces all generations independently, without turning into other branches', () => {
    const tree = fixture();
    const trace = lineage(tree, 'child');
    expect(trace.ancestors).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G']));
    expect(trace.descendants).toEqual(new Set(['baby']));
    expect(trace.connects('A', 'child')).toBe(true);
    expect(trace.connects('G', 'D')).toBe(true);
    expect(trace.connects('child', 'baby')).toBe(true);
    expect(trace.connects('partner', 'baby')).toBe(false);
    expect(trace.includes('parents', 'sibling')).toBe(false);
    expect(trace.includes('other')).toBe(false);
    expect(trace.role('child')).toBeUndefined();
    expect(nearestAncestors(tree, 'child')).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F']));
    expect(lineageLines(layoutAll(tree, 'child'), lineage(tree))).toEqual([]);
  });

  it('reaches great-great-grandchildren through every union and leaves co-parents unmarked', () => {
    const tree = fixture();
    const trace = lineage(tree, 'G');
    expect(trace.ancestors.size).toBe(0);
    expect(trace.descendants).toEqual(new Set(['D', 'A', 'uncle', 'child', 'sibling', 'half', 'baby']));
    const chart = layoutAll(tree, 'G');
    expect(new Set(drops(tree, chart, 'G').map((l) => l.childId))).toEqual(trace.descendants);
    expect(trace.connects('A', 'half')).toBe(true);
    expect(trace.connects('X', 'half')).toBe(false);
    expect(trace.connects('B', 'sibling')).toBe(false);
  });

  it('keeps both paths when two lines rejoin and a child has another family', () => {
    const tree = fixture();
    tree.families.older.children.push({ id: 'E', relation: 'birth' });
    tree.families.other.children.push({ id: 'child', relation: 'adopted' });
    for (const id of ['G', 'child']) {
      const trace = lineage(tree, id);
      expect(trace.connects('G', 'D')).toBe(true);
      expect(trace.connects('G', 'E')).toBe(true);
      expect(trace.connects('A', 'child')).toBe(true);
      expect(trace.connects('B', 'child')).toBe(true);
      expect(trace.includes('other', 'child')).toBe(true);
      expect(trace.connects('X', 'child')).toBe(id === 'child');
    }
  });

  it('finishes on cyclic records and handles deep lines without recursion', () => {
    const tree = createTree('Test');
    const count = 12000;
    for (let i = 0; i < count; i++) {
      const id = 'p' + i;
      tree.people[id] = { id, sex: 'U', names: {} };
      tree.families[id] = {
        id,
        partners: [id],
        status: 'married',
        children: [{ id: 'p' + ((i + 1) % count), relation: 'birth' }],
      };
    }
    const trace = lineage(tree, 'p0');
    expect(trace.ancestors.size).toBe(count - 1);
    expect(trace.descendants.size).toBe(count - 1);
    expect(trace.role('p0')).toBeUndefined();
  });

  it('keeps the correct endpoints through branch merging, rotation and mirrored butterfly wings', () => {
    const tree = fixture();
    const up = layoutAncestors(tree, 'child', 4);
    for (const chart of [
      layoutAll(tree, 'child'),
      layoutAll(tree, 'child', true),
      up,
      layoutFamily(tree, 'child', 4, 3),
      layoutFamily(tree, 'child', 4, 3, true),
      layoutButterfly(tree, 'A', 3, 3),
      classicLayout(tree, 'child', true),
    ]) {
      const connections = drops(tree, chart, 'child');
      expect(connections.map((l) => l.childId).sort()).toEqual(
        chart === up ? ['A', 'B', 'D', 'child'] : ['A', 'B', 'D', 'baby', 'child'],
      );
      for (const line of connections) {
        const card = chart.cards.find((c) => c.personId === line.childId && !c.duplicate)!;
        const end = line.points.at(-1)!;
        expect(end[0]).toBeCloseTo(card.x + (card.dir === 'hr' ? CARD_W : card.dir === 'h' ? 0 : CARD_W / 2));
        expect(end[1]).toBeCloseTo(card.y + (card.dir ? CARD_H / 2 : 0));
      }
    }
  });

  it('connects each parent only as far as the junction and both parents for their child', () => {
    const tree = fixture();
    for (const chart of [
      layoutAll(tree, 'child'),
      layoutAll(tree, 'child', true),
      layoutAncestors(tree, 'child', 4),
      layoutFamily(tree, 'child', 4, 3, true),
      layoutDescendants(tree, 'A', 2),
      layoutButterfly(tree, 'A', 3, 3),
      classicLayout(tree, 'child', true),
    ]) {
      const pair = (id: string) => lineageLines(chart, lineage(tree, id)).find((l) => l.pair && l.familyId === 'parents')!;
      const both = pair('child');
      const [first, last] = both.pair!;
      const middle = Math.floor(both.points.length / 2);
      expect(pair(first).points).toEqual(both.points.slice(0, middle + 1));
      expect(pair(last).points).toEqual(both.points.slice(middle));
      for (const [id, point] of [[first, both.points[0]], [last, both.points.at(-1)!]] as const) {
        const card = chart.cards.find((c) => c.personId === id)!;
        expect(Math.abs(point[0] - card.x - CARD_W / 2)).toBeLessThanOrEqual(CARD_W / 2);
        expect(Math.abs(point[1] - card.y - CARD_H / 2)).toBeLessThanOrEqual(CARD_H / 2);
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
      const lines = lineageLines(chart, lineage(tree, 'child'));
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
    const trace = lineage(tree, 'half');
    const lines = lineageLines(chart, trace);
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
    const trace = lineage(tree, 'D');
    expect(trace.ancestors).toEqual(new Set(['G']));
    expect(lineageLines(chart, trace).find((l) => l.childId === 'D')?.dashed).toBe(true);
    expect(drops(tree, chart, 'G').find((l) => l.childId === 'D')?.dashed).toBe(true);
  });
});
