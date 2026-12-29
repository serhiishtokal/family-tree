import type { TreeData } from '../app/model/types';
import { CARD_W, CARD_H, type ChartLayout, type LinkLine } from '../app/layout/types';
import { arrange } from '../app/layout/arrange';

const CW = CARD_W,
  CH = CARD_H,
  PAIR = 42,
  GAP = 38,
  ROW = 166;

export function layout(tree: TreeData, root: string, whole = false): ChartLayout {
  const { pos, families: fs } = arrange(tree, root, { w: CW, hGap: GAP, coupleGap: PAIR, row: ROW }, whole ? 'singleTree' : 'closeFamily');
  // Batch edges by paint style. Each connector starts with its own move command.
  const connectors: LinkLine[] = [];
  const strokes: Record<string, string[]> = { line: [], pair: [], joint: [], knot: [] };
  const path = (d: string, cl = 'line') => strokes[cl].push(d);
  const dot = (x: number, y: number, r: number, cl: string) => {
    const arc = 'a' + r + ' ' + r + ' 0 1 0 ';
    path('M' + (x - r) + ' ' + y + arc + r * 2 + ' 0' + arc + -r * 2 + ' 0Z', cl);
  };
  const lanes = new Map<number, { start: number; end: number }[][]>();
  for (const f of fs) {
    const ps = f.parents
      .filter((id) => pos.has(id))
      .map((id) => ({ id, ...pos.get(id)! }))
      .sort((a, b) => a.x - b.x);
    const kids = f.kids
      .map((i) => pos.get(i)!)
      .filter(Boolean)
      .sort((a, b) => a.x - b.x);
    if (!ps.length) {
      if (kids.length > 1) {
        const middle = kids[0].y - CH / 2 - 24;
        path('M' + kids[0].x + ' ' + middle + ' H' + kids.at(-1)!.x);
        for (const k of kids) path('M' + k.x + ' ' + middle + ' V' + (k.y - CH / 2));
      }
      continue;
    }
    const y = ps[0].y,
      x = (ps[0].x + ps.at(-1)!.x) / 2;
    let base = y + CH / 2;
    if (ps.length > 1) {
      base = y;
      if (ps.at(-1)!.x - ps[0].x > CW + PAIR + 1) {
        base = y + CH / 2 + 12;
        path(
          'M' + ps[0].x + ' ' + (y + CH / 2) + ' V' + base + ' H' + ps.at(-1)!.x + ' V' + (y + CH / 2),
          'pair',
        );
      } else path('M' + (ps[0].x + CW / 2) + ' ' + y + ' H' + (ps.at(-1)!.x - CW / 2), 'pair');
    }
    if (kids.length) {
      if (ps.length === 2) {
        const left = ps[0].x, right = ps[1].x;
        connectors.push({
          key: f.id + '-pair',
          familyId: f.id,
          pair: [ps[0].id, ps[1].id],
          points: base === y
            ? [[left + CW / 2, y], [x, base], [right - CW / 2, y]]
            : [[left, y + CH / 2], [left, base], [x, base], [right, base], [right, y + CH / 2]],
        });
      }
      let lane = 0;
      const start = Math.min(x, kids[0].x),
        end = Math.max(x, kids.at(-1)!.x);
      if (!lanes.has(y)) lanes.set(y, []);
      const row = lanes.get(y)!;
      // Intervals in a single lane are disjoint and sorted, so only two neighbors can block this line.
      for (; ; lane++) {
        const ranges = (row[lane] ??= []);
        let low = 0,
          high = ranges.length;
        while (low < high) {
          const mid = (low + high) >>> 1;
          if (ranges[mid].start < start) low = mid + 1;
          else high = mid;
        }
        if (
          (low > 0 && ranges[low - 1].end >= start - 4) ||
          (low < ranges.length && ranges[low].start <= end + 4)
        )
          continue;
        ranges.splice(low, 0, { start, end });
        break;
      }
      const middle = y + ROW / 2 + ((lane % 7) - (whole ? 2 : 0)) * 9;
      path('M' + x + ' ' + base + ' V' + middle + ' M' + start + ' ' + middle + ' H' + end);
      for (const k of kids) path('M' + k.x + ' ' + middle + ' V' + (k.y - CH / 2));
      connectors.push({ key: f.id + '-stem', familyId: f.id, points: [[x, base], [x, middle]] });
      for (const { id, relation } of tree.families[f.id].children) {
        const child = pos.get(id);
        if (child) connectors.push({ key: 'child-' + connectors.length, familyId: f.id, childId: id,
          dashed: relation !== 'birth',
          lead: [[x, middle]], points: [[child.x, middle], [child.x, child.y - CH / 2]] });
      }
      if (kids.length > 1) dot(x, middle, 2.7, 'joint');
    }
    if (ps.length > 1) dot(x, base, 5, 'knot');
  }
  const xs = [...pos.values()].map((q) => q.x),
    ys = [...pos.values()].map((q) => q.y);
  const extra = fs.some((f) => !f.parents.length && f.kids.length > 1) ? 24 : 0;
  const bounds = {
    l: Math.min(...xs) - CW / 2 - 8,
    r: Math.max(...xs) + CW / 2 + 8,
    t: Math.min(...ys) - CH / 2 - 8 - extra,
    b: Math.max(...ys) + CH / 2 + 8,
  };
  const paths = Object.entries(strokes)
    .filter(([, parts]) => parts.length)
    .map(([cls, parts]) => ({ cls, d: parts.join('') }));
  return {
    cards: Array.from(pos, ([id, p]) => ({
      key: id,
      personId: id,
      x: p.x - CW / 2,
      y: p.y - CH / 2,
      role: 'main',
    })),
    lines: [],
    paths,
    connectors,
    bounds: { minX: bounds.l, minY: bounds.t, maxX: bounds.r, maxY: bounds.b },
  };
}
