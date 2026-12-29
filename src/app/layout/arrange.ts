import type { TreeData } from '../model/types';
import { nearestAncestors, type Lineage } from './lineage';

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
  weight: number;
  offset: number;
  links: { g: Group; d: number; marked?: boolean }[];
}
interface Point {
  x: number;
  y: number;
  dx: number;
}

interface Spacing {
  w: number;
  hGap: number;
  coupleGap: number;
  row: number;
}

export function arrange(
  tree: TreeData,
  root: string,
  spacing: Spacing,
  mode: 'whole' | 'singleTree' | 'closeFamily',
  selection?: Lineage,
) {
  const { w: CW, hGap: GAP, coupleGap: PAIR, row: ROW } = spacing;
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
  if (mode !== 'closeFamily') {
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
        weight: 1,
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
        const marked = selection?.includes(f.id, id);
        p.links.push({ g: k, d: kx - dx, marked });
        k.links.push({ g: p, d: dx - kx, marked });
      }
    }
    if (groups.length > 1) {
      const anchor = mode === 'whole' ? group.get(component[0]) : undefined;
      if (anchor) {
        const central = new Set([anchor]);
        // Include both partners' parents, then the focused person's own
        // grandparents. Large in-law branches should not divide those pairs.
        for (const link of anchor.links) if (link.g.y < anchor.y) central.add(link.g);
        for (const id of nearestAncestors(tree, component[0])) central.add(group.get(id)!);
        seed(anchor);
        alignRows(rows, GAP, central);
        if (selection?.selectedId && componentOf.get(selection.selectedId) === component) {
          alignSelection(group.get(selection.selectedId)!, rows, GAP, CW);
        }
      } else alignRows(rows, GAP);
    }
    const left = Math.min(...groups.map((g) => g.x - g.w / 2)),
      shift = isFinite(edge) ? edge + CW - left : 0;
    for (const g of groups) for (const id of g.ids) pos.get(id)!.x = g.x + pos.get(id)!.dx + shift;
    edge = Math.max(...groups.map((g) => g.x + g.w / 2)) + shift;
  }
  return { pos, families: fs };
}

// In an ordered row each group needs space for its cards plus the gap.
// Subtract that minimum spacing and the remaining positions only need to
// be non-decreasing. Pool neighboring blocks until the weighted means fit.
function separate(row: Group[], gap: number) {
  const blocks: { end: number; sum: number; weight: number }[] = [];
  let offset = 0;
  for (const [i, g] of row.entries()) {
    g.offset = offset + g.w / 2;
    offset += g.w + gap;
    let weight = g.weight;
    let sum = (g.target - g.offset) * weight;
    while (blocks.length) {
      const prev = blocks.at(-1)!;
      if (prev.sum * weight <= sum * prev.weight) break;
      blocks.pop();
      sum += prev.sum;
      weight += prev.weight;
    }
    blocks.push({ end: i + 1, sum, weight });
  }
  let i = 0;
  for (const block of blocks) {
    const shift = block.sum / block.weight;
    for (; i < block.end; i++) row[i].x = row[i].offset + shift;
  }
}

// Start at the central couple and align each parent junction with its
// child's card. Other relatives can then spread out on either side.
function seed(group: Group) {
  const reached = new Set([group]);
  for (const g of reached) {
    for (const { g: next, d } of g.links) {
      if (reached.has(next)) continue;
      reached.add(next);
      next.x = g.x - d;
    }
  }
}

function alignRows(rows: Map<number, Group[]>, gap: number, central?: Set<Group>) {
  const levels = [...rows.keys()].sort((a, b) => a - b);
  const reverse = levels.slice().reverse();
  if (!central) {
    for (const row of rows.values()) {
      let cur = -row.reduce((s, g) => s + g.w + gap, 0) / 2 + gap / 2;
      for (const g of row) {
        g.x = cur + g.w / 2;
        cur += g.w + gap;
      }
    }
  }

  // First order the generations in alternating directions. Then use both
  // ends of every connection and keep the order fixed for the final passes.
  for (let round = 0; round < 22; round++) {
    const dir = round % 2 === 0 ? 1 : -1;
    for (const y of dir === 1 ? levels : reverse) {
      const row = rows.get(y)!;
      for (const g of row) {
        let sum = 0,
          count = 0;
        // A soft constraint keeps the first two ancestral rows together
        // even when one side has many more cousins than the other.
        const bias = central?.has(g) ? 80 : 0;
        for (const { g: neighbor, d } of g.links) {
          if ((!central || round < 8) && (neighbor.y - y) * dir >= 0) continue;
          sum += neighbor.x + d;
          count++;
        }
        if (!central && !count) {
          for (const edge of g.links) sum += edge.g.x + edge.d;
          count = g.links.length;
        }
        g.weight = central ? count + bias || 1 : 1;
        g.target = count + bias ? sum / (count + bias) : g.x;
        if (!central && round >= 8) g.target = (g.target + g.x) / 2;
      }
      if (round < (central ? 12 : 8)) row.sort((a, b) => a.target - b.target || a.x - b.x);
      separate(row, gap);
    }
  }
}

// Work outward from the selected generation. A parent should sit above
// their child's card and siblings should share the space below their parents.
// Partners move as a unit. Leave compact rows and the selected row alone.
function alignSelection(anchor: Group, rows: Map<number, Group[]>, gap: number, cardWidth: number) {
  const levels = [...rows.keys()].sort((a, b) => Math.abs(a - anchor.y) - Math.abs(b - anchor.y));
  for (const y of levels) {
    if (y === anchor.y) continue;
    const inner = y - Math.sign(y - anchor.y);
    const row = rows.get(y)!;
    const branch: Group[] = [];
    const others: Group[] = [];
    let stretched = false;
    for (const g of row) {
      let sum = 0, count = 0;
      for (const { g: neighbor, d, marked } of g.links) {
        if (!marked || neighbor.y !== inner) continue;
        const joint = neighbor.x + d;
        if (Math.abs(joint - g.x) > 2 * cardWidth) stretched = true;
        sum += joint;
        count++;
      }
      g.weight = 1;
      g.target = count ? sum / count : g.x;
      if (count) branch.push(g);
      else others.push(g);
    }
    if (!stretched) continue;

    // First fit related groups around the actual connector junctions.
    // Keep that block together when making room in the surrounding row.
    branch.sort((a, b) => a.target - b.target || a.x - b.x);
    separate(branch, gap);
    const center = (branch[0].x + branch.at(-1)!.x) / 2;
    const split = others.findIndex((g) => g.x > center);
    for (const g of branch) {
      g.target = g.x;
      g.weight = 24;
    }
    const index = split < 0 ? others.length : split;
    separate(others.slice(0, index).concat(branch, others.slice(index)), gap);
  }
}
