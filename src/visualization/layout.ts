import type { TreeData } from '../app/model/types';
import { CARD_W, CARD_H, type ChartLayout, type LinkLine } from '../app/layout/types';
interface Family {
  id: string;
  parents: string[];
  kids: string[];
}
interface Group {
  ids: string[];
  x: number;
  y: number;
  w: number;
  target: number;
  offset: number;
  links: { g: Group; d: number }[];
}
export interface Point {
  x: number;
  y: number;
  dx: number;
}
const CW = CARD_W,
  CH = CARD_H,
  PAIR = 42,
  GAP = 38,
  ROW = 166;

export function layout(tree: TreeData, root: string, whole = false): ChartLayout {
  const D = {
    people: Object.values(tree.people),
    family: new Map<string, Family>(),
    origin: new Map<string, string[]>(),
    unions: new Map<string, string[]>(),
  };
  for (const id of Object.keys(tree.people)) {
    D.origin.set(id, []);
    D.unions.set(id, []);
  }
  for (const f of Object.values(tree.families)) {
    D.family.set(f.id, { id: f.id, parents: f.partners, kids: f.children.map((c) => c.id) });
    for (const id of f.partners) D.unions.get(id)!.push(f.id);
    for (const c of f.children) D.origin.get(c.id)!.push(f.id);
  }
  const fam = (id: string) => D.family.get(id)!;
  // Treat partners as one horizontal group. Children remain attached to
  // their own family, including when a parent has more than one partner.
  const show = new Set([root]),
    shownFamilies = new Set<string>();
  const include = (f: Family, siblings = true) => {
    if (!f) return;
    shownFamilies.add(f.id);
    f.parents.forEach((i) => show.add(i));
    if (siblings) f.kids.forEach((i) => show.add(i));
  };
  if (whole) {
    D.people.forEach((p) => show.add(p.id));
    D.family.forEach((f) => include(f));
  } else {
    const peers = [root];
    for (const i of D.unions.get(root)!) {
      include(fam(i));
      peers.push(...fam(i).parents.filter((k) => k !== root));
    }
    for (const i of peers) for (const j of D.origin.get(i)!) include(fam(j));
    if (D.unions.get(root)!.length === 0) {
      for (const i of D.origin.get(root)!)
        for (const parent of fam(i).parents) for (const j of D.origin.get(parent)!) include(fam(j), false);
    }
  }
  const fs = Array.from(shownFamilies, fam);
  const adj = new Map<string, [string, number][]>([...show].map((id) => [id, []])),
    mates = new Map<string, string[]>([...show].map((id) => [id, []]));
  function connect(a: string, b: string, d: number) {
    if (a === b || !show.has(a) || !show.has(b)) return;
    adj.get(a)!.push([b, d]);
    adj.get(b)!.push([a, -d]);
    if (!d) {
      mates.get(a)!.push(b);
      mates.get(b)!.push(a);
    }
  }
  for (const f of fs) {
    const ps = f.parents,
      cs = f.kids.filter((id) => show.has(id));
    for (const a of ps.slice(1)) connect(ps[0], a, 0);
    if (!ps.length)
      for (const b of cs.slice(1)) {
        adj.get(cs[0])!.push([b, 0]);
        adj.get(b)!.push([cs[0], 0]);
      }
    for (const a of ps) for (const b of cs) connect(a, b, 1);
  }
  const gen = new Map<string, number>(),
    components: string[][] = [];
  for (const a of [root, ...show]) {
    if (gen.has(a)) continue;
    const q = [a];
    gen.set(a, 0);
    for (const b of q)
      for (const [c, d] of adj.get(b)!)
        if (!gen.has(c)) {
          gen.set(c, gen.get(b)! + d);
          q.push(c);
        }
    components.push(q);
  }
  const pos = new Map<string, Point>(),
    group = new Map<string, Group>(),
    rows = new Map<number, Group[]>();
  // Partition once, including isolated branches and people with multiple partners.
  const componentFamilies = new Map<string[], Family[]>(),
    componentOf = new Map<string, string[]>();
  for (const component of components) {
    componentFamilies.set(component, []);
    for (const id of component) componentOf.set(id, component);
  }
  const pairs = new Map<string, Family[]>();
  for (const f of fs) {
    if (!f.parents.length) continue;
    componentFamilies.get(componentOf.get(f.parents[0])!)!.push(f);
    for (const id of f.parents) {
      if (!pairs.has(id)) pairs.set(id, []);
      pairs.get(id)!.push(f);
    }
  }
  let edge = -Infinity;
  for (const component of components) {
    rows.clear();
    const groups: Group[] = [];
    for (const a of component) {
      if (group.has(a)) continue;
      const list = [a];
      for (const b of list)
        for (const c of mates.get(b)!) if (!list.includes(c) && gen.get(c)! === gen.get(a)!) list.push(c);
      let start: string | undefined = list.find((i) => mates.get(i)!.length <= 1) || list[0],
        order: string[] = [];
      while (start) {
        order.push(start);
        start = mates.get(start)!.find((i) => list.includes(i) && !order.includes(i));
      }
      for (const b of list) if (!order.includes(b)) order.push(b);
      if (order.length === 2) {
        const f = pairs.get(order[0])?.find((x) => x.parents.includes(order[1]));
        if (f && f.parents[0] === order[1]) order.reverse();
      }
      const g: Group = {
        target: 0,
        offset: 0,
        ids: order,
        w: order.length * (CW + PAIR) - PAIR,
        y: gen.get(a)!,
        x: 0,
        links: [],
      };
      groups.push(g);
      if (!rows.has(g.y)) rows.set(g.y, []);
      rows.get(g.y)!.push(g);
      order.forEach((id, i) => {
        group.set(id, g);
        pos.set(id, { x: 0, y: g.y * ROW, dx: (i - (order.length - 1) / 2) * (CW + PAIR) });
      });
    }
    for (const f of componentFamilies.get(component)!) {
      const p = group.get(f.parents[0])!,
        dx = f.parents.reduce((s, i) => s + pos.get(i)!.dx, 0) / f.parents.length;
      for (const id of f.kids) {
        if (!show.has(id)) continue;
        const k = group.get(id)!;
        if (!k || k === p) continue;
        const kx = pos.get(id)!.dx;
        p.links.push({ g: k, d: kx - dx });
        k.links.push({ g: p, d: dx - kx });
      }
    }
    const levels = [...rows.keys()].sort((a, b) => a - b);
    for (const line of rows.values()) {
      let cur = -line.reduce((s, g) => s + g.w + GAP, 0) / 2 + GAP / 2;
      for (const g of line) {
        g.x = cur + g.w / 2;
        cur += g.w + GAP;
      }
    }
    // Monotone spacing keeps wide sibling groups and remarriages from overlapping.
    function settle(line: Group[], dir: number, round: number) {
      for (const g of line) {
        const edges = g.links.filter((e) => (e.g.y - g.y) * dir < 0);
        const sides = edges.length ? edges : g.links;
        g.target = sides.length ? sides.reduce((s, e) => s + e.g.x + e.d, 0) / sides.length : g.x;
        if (round >= 8) g.target = (g.target + g.x) / 2;
      }
      if (round < 8) line.sort((a, b) => a.target - b.target || a.x - b.x);
      let offset = 0;
      const blocks: { a: Group[]; sum: number }[] = [];
      for (const g of line) {
        g.offset = offset + g.w / 2;
        offset += g.w + GAP;
        blocks.push({ a: [g], sum: g.target - g.offset });
        while (blocks.length > 1) {
          const x = blocks.at(-2)!,
            y = blocks.at(-1)!;
          if (x.sum / x.a.length <= y.sum / y.a.length) break;
          x.a.push(...y.a);
          x.sum += y.sum;
          blocks.pop();
        }
      }
      for (const b of blocks) for (const g of b.a) g.x = g.offset + b.sum / b.a.length;
    }
    for (let round = 0; round < 22; round++) {
      const dir = round % 2 === 0 ? 1 : -1;
      for (const y of dir === 1 ? levels : [...levels].reverse()) settle(rows.get(y)!, dir, round);
    }
    const left = Math.min(...groups.map((g) => g.x - g.w / 2)),
      shift = isFinite(edge) ? edge + CW - left : 0;
    for (const g of groups) for (const id of g.ids) pos.get(id)!.x = g.x + pos.get(id)!.dx + shift;
    edge = Math.max(...groups.map((g) => g.x + g.w / 2)) + shift;
  }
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
      .map((i) => pos.get(i)!)
      .filter(Boolean)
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
        connectors.push({ key: f.id + '-pair', familyId: f.id, points: base === y
          ? [[left + CW / 2, y], [right - CW / 2, y]]
          : [[left, y + CH / 2], [left, base], [right, base], [right, y + CH / 2]] });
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
      for (const id of f.kids) {
        const child = pos.get(id);
        if (child) connectors.push({ key: 'child-' + connectors.length, familyId: f.id, childId: id,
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
