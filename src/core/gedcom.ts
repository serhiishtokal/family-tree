import { tr } from './language';
export interface GedNode {
  t: string;
  val: string;
  id: string;
  c: GedNode[];
}
export type MaybeNode = GedNode | null | undefined;
export interface Family {
  id: string;
  parents: string[];
  kids: string[];
  f: GedNode;
}
export type Genealogy = ReturnType<typeof index>;
export const clean = (s: string) =>
  String(s || '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim();
export const node = (t: string, val = '', id = ''): GedNode => ({ t, val, id, c: [] });
export const all = (n: MaybeNode, t: string) => n?.c.filter((x) => x.t === t) || [];
export const get = (n: MaybeNode, t: string) => n?.c.find((x) => x.t === t);
export const v = (n: MaybeNode, t: string) => get(n, t)?.val || '';
export const ptr = (id: string) => '@' + id + '@';
export const unref = (s?: string) => s?.match(/^@([^@]+)@$/)?.[1] || '';

export const lines = (n: MaybeNode) =>
  !n
    ? ''
    : n.val +
      n.c
        .filter((x) => x.t === 'CONT' || x.t === 'CONC')
        .map((x) => (x.t === 'CONT' ? '\n' : '') + x.val)
        .join('');
export const put = (n: GedNode, t: string, s = '', keep = false) => {
  let x = get(n, t);
  if (!s && !keep) {
    if (x) n.c.splice(n.c.indexOf(x), 1);
    return;
  }
  if (!x) n.c.push((x = node(t)));
  if (lines(x) !== s) {
    const parts = String(s).replace(/\r/g, '').split('\n');
    x.val = parts.shift()!;
    x.c = x.c.filter((c) => !['CONT', 'CONC'].includes(c.t));
    x.c.push(...parts.map((p) => node('CONT', p)));
  }
  return x;
};
export function parse(ged: string) {
  const roots: GedNode[] = [],
    stack: GedNode[] = [],
    seen = new Set<string>();
  for (const line of ged.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^(\d+) +(?:(@[^@]+@) +)?([A-Za-z0-9_]+)(?: (.*))?$/);
    if (!m || +m[1] > stack.length || +m[1] > 99)
      throw Error('The GEDCOM structure is invalid. No changes were made.');
    const [, level, id, t, val = ''] = m;
    const n = node(t, val, unref(id));
    if (n.id) {
      if (seen.has(n.id)) throw Error('Duplicate record ID ' + n.id);
      seen.add(n.id);
    }
    stack.length = +level;
    if (stack.length) stack.at(-1)!.c.push(n);
    else roots.push(n);
    stack.push(n);
  }
  if (roots[0]?.t !== 'HEAD' || roots.at(-1)?.t !== 'TRLR')
    throw Error('Choose a complete GEDCOM file with a header and trailer.');
  return roots;
}
export function serialize(records: GedNode[]) {
  const rows: string[] = [];
  function write(n: GedNode, k: number) {
    rows.push(k + ' ' + (n.id ? ptr(n.id) + ' ' : '') + n.t + (n.val ? ' ' + n.val : ''));
    n.c.forEach((x) => write(x, k + 1));
  }
  records.forEach((n) => write(n, 0));
  return '\uFEFF' + rows.join('\r\n');
}
export function newGed() {
  return '\uFEFF0 HEAD\r\n1 SOUR FamilyArchive\r\n1 GEDC\r\n2 VERS 5.5.1\r\n2 FORM LINEAGE-LINKED\r\n1 CHAR UTF-8\r\n0 TRLR';
}
export function index(records: GedNode[]) {
  const byId = new Map(records.filter((n) => n.id).map((n) => [n.id, n]));
  const people = records.filter((n) => n.t === 'INDI'),
    families = records.filter((n) => n.t === 'FAM'),
    sources = records.filter((n) => n.t === 'SOUR');
  const origin = new Map<string, string[]>(),
    unions = new Map<string, string[]>(),
    family = new Map<string, Family>(),
    citations = new Map<string, { p: GedNode; a: GedNode }[]>();
  let missing = 0;
  for (const p of people) {
    if (!p.id) throw Error('A person is missing a record ID.');
    origin.set(p.id, []);
    unions.set(p.id, []);
  }
  for (const f of families) {
    if (!f.id) throw Error('A family is missing a record ID.');
    const parents: string[] = [],
      kids: string[] = [];
    for (const a of f.c) {
      const isChild = a.t === 'CHIL';
      if (!isChild && !['HUSB', 'WIFE'].includes(a.t)) continue;
      const id = unref(a.val),
        links = (isChild ? origin : unions).get(id);
      if (!links) {
        missing++;
        continue;
      }
      if (!links.includes(f.id)) {
        links.push(f.id);
        (isChild ? kids : parents).push(id);
      }
    }
    family.set(f.id, { id: f.id, parents, kids, f });
  }
  for (const p of people) {
    for (const a of p.c.filter((a) => ['FAMC', 'FAMS'].includes(a.t))) {
      const f = family.get(unref(a.val)),
        child = a.t === 'FAMC';
      if (!f) {
        missing++;
        continue;
      }
      const links = (child ? origin : unions).get(p.id)!;
      if (!links.includes(f.id)) {
        links.push(f.id);
        (child ? f.kids : f.parents).push(p.id);
      }
    }
    const scan = (n: GedNode) => {
      for (const a of n.c) {
        if (a.t === 'SOUR' && unref(a.val)) {
          const id = unref(a.val);
          if (!citations.has(id)) citations.set(id, []);
          citations.get(id)!.push({ p, a });
        }
        scan(a);
      }
    };
    scan(p);
  }
  return { byId, people, families, sources, origin, unions, family, citations, missing };
}
export const given = (p: MaybeNode) => v(get(p, 'NAME'), 'GIVN') || v(p, 'NAME').split('/')[0].trim();
export const surname = (p: MaybeNode) => v(get(p, 'NAME'), 'SURN') || v(p, 'NAME').split('/')[1] || '';
export const label = (p: MaybeNode) =>
  v(p, 'NAME').replaceAll('/', '').trim().replace(/\s+/g, ' ') ||
  [given(p), surname(p)].filter(Boolean).join(' ') ||
  tr('Unnamed · ') + (p?.id || '');
export const nick = (p: MaybeNode) => v(get(p, 'NAME'), '_MARNM');
export const year = (s: string) => s?.match(/\b\d{4}\b/g)?.at(-1) || '';
export const shortDate = (s: string) => {
  const y = year(s);
  if (!y) return s || '';
  const start = s.startsWith('FROM ') ? year(s.split(' TO ')[0]) : '';
  return (s.match(/^ABT /i) ? tr('c. ') : '') + (start && start !== y ? start + '–' : '') + y;
};
export const contact = (p: MaybeNode, t: string) => all(p, 'RESI').find((r) => get(r, t));
export const addressOf = (p: MaybeNode) => {
  const addr = get(contact(p, 'ADDR'), 'ADDR');
  const value = v(addr, 'ADR1') || addr?.val || '';
  return value === 'Email' && contact(p, 'EMAIL') ? '' : value;
};
export const dateOf = (p: MaybeNode, tag: string) => v(get(p, tag), 'DATE');
export const lifespan = (p: MaybeNode) => {
  const b = shortDate(dateOf(p, 'BIRT')),
    d = shortDate(dateOf(p, 'DEAT'));
  if (get(p, 'DEAT')) return b || d ? (b || '?') + ' – ' + (d || '?') : tr('Deceased');
  return b ? tr('b. ') + b : '';
};
export const sexLabel = (p: MaybeNode) =>
  (({ F: 'Female', M: 'Male' }) as Record<string, string>)[v(p, 'SEX')] || 'Unspecified';
export const initials = (p: MaybeNode) =>
  [given(p).trim()[0], surname(p).trim()[0]].filter(Boolean).join('').toUpperCase() || '?';
export const keyText = (p: GedNode) =>
  [label(p), nick(p), p.id, dateOf(p, 'BIRT'), dateOf(p, 'DEAT'), ...p.c.map((e) => v(e, 'PLAC'))]
    .join(' ')
    .toLocaleLowerCase();
const collator = new Intl.Collator('uk', { numeric: true });
export const alpha = (a: GedNode, b: GedNode) => collator.compare(label(a), label(b));
// An edited person gets a fresh node, so cached text never outlives that version.
const searchText = new WeakMap<GedNode, string>();
export function matching(query: string) {
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return (p: GedNode) => {
    if (!words.length) return true;
    let text = searchText.get(p);
    if (text === undefined) {
      text = keyText(p);
      searchText.set(p, text);
    }
    return words.every((word) => text.includes(word));
  };
}
export const unique = <T>(a: T[]) => [...new Set(a)];
