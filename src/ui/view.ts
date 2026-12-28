import { archiveKey } from './password';
import type { GedNode } from '../core/gedcom';
import { $, esc } from './dom';
import { ico, count, btn, pop, notice, sectionHead, dismiss } from './controls';
import { state, historyStack, rec, isSolo, fam, relativesOf } from '../core/session';
import { profileImage, portrait, media, mediaKey, imageURL } from '../media/photos';
import {
  label,
  lifespan,
  matching,
  alpha,
  v,
  clean,
  lines,
  get,
  year,
  dateOf,
  sexLabel,
  serialize,
  all,
  unref,
  unique,
  contact,
  nick,
} from '../core/gedcom';
import { dims, selectOnMap, draw } from '../visualization/viewport';
import { attachmentPanel } from './attachments';
export function header() {
  $('brand').innerHTML =
    '<span class="logo">' +
    ico('leaf', 26) +
    '</span><span class="identity"><b>' +
    esc(state.tree.name) +
    '</b><small>' +
    count(state.D.people.length, 'person', 'people') +
    ' · ' +
    count(state.D.families.length, 'family', 'families') +
    '</small></span>' +
    ico('down', 15);
  $('nav').innerHTML = [
    ['tree', 'Tree', 'tree'],
    ['people', 'People', 'people'],
    ['sources', 'Sources', 'book'],
    ['studio', 'Studio', 'leaf'],
  ]
    .map(([id, t, i]) => btn('view', t, i, state.view === id ? 'active' : '', id, t))
    .join('');
  $('tools').innerHTML =
    '<button data-act="undo" aria-label="Undo last change" title="Undo last change (Ctrl + Z)" ' +
    (!historyStack.length ? 'disabled' : '') +
    '>' +
    ico('undo') +
    '</button>' +
    btn('files', 'File', 'file', 'fileBtn', '', 'File options') +
    btn(
      'exportArchive',
      'Export archive',
      'save',
      'primary' + (state.dirty ? ' dirty' : ''),
      '',
      'Export archive',
    );
  $('searchIcon').innerHTML = ico('search', 17);
  $('search').value = state.query;
  document.title = (state.dirty ? '• ' : '') + state.tree.name + ' · Family archive';
}
export function treeMenu(anchor: HTMLElement) {
  pop(
    anchor,
    '<h3>My trees</h3>' +
      state.db.trees
        .map((t) =>
          btn('switch', t.name, t === state.tree ? 'check' : 'tree', t === state.tree ? 'chosen' : '', t.key),
        )
        .join('') +
      '<hr>' +
      btn('newTree', 'Create a tree', 'plus') +
      btn('rename', 'Rename this tree', 'edit') +
      btn('import', 'Import GEDCOM', 'upload'),
  );
}
export function filesMenu(anchor: HTMLElement) {
  pop(
    anchor,
    '<h3>Trees, photos and files</h3>' +
      btn('openArchive', 'Open archive', 'upload') +
      btn('exportArchive', 'Export archive', 'save') +
      btn('save', 'Save standalone HTML', 'file') +
      btn('protect', archiveKey ? 'Archive password · On' : 'Archive password', 'link') +
      btn('studio', 'Open Studio', 'leaf') +
      '<hr><h3>Genealogy files</h3>' +
      btn('import', 'Import GEDCOM', 'upload') +
      btn('export', 'Export this tree (.ged)', 'save') +
      '<hr>' +
      btn('help', 'How to use this file', 'help'),
  );
}
export function rowPerson(p: GedNode, description = '', act = 'goto', right = '') {
  return (
    '<button class="personRow" data-act="' +
    act +
    '" data-id="' +
    esc(p.id) +
    '">' +
    profileImage(p) +
    '<span><b>' +
    esc(label(p)) +
    '</b><small>' +
    esc(description || lifespan(p) || p.id) +
    '</small></span>' +
    right +
    '</button>'
  );
}
export function searchResults() {
  const q = $('search').value.trim(),
    popup = $('results');
  if (state.view === 'people') {
    state.query = q;
    register();
    $('register').scrollTop = 0;
    popup.hidden = true;
    return;
  }
  popup.hidden = !q;
  if (!q) return;
  const results = state.D.people.filter(matching(q)).sort(alpha);
  popup.innerHTML =
    '<h3>' +
    count(results.length, 'match', 'matches') +
    '</h3>' +
    results
      .slice(0, 40)
      .map((p) => rowPerson(p, [lifespan(p), p.id].filter(Boolean).join(' · ')))
      .join('') +
    (results.length > 40 ? notice('Type more to narrow the results.') : '');
}
export function gotoPerson(id: string, target = 'tree') {
  if (!state.D.origin.has(id)) return;
  state.selected = id;
  state.openPanel = true;
  state.pane = 'Facts';
  if (target === 'tree') {
    state.focus = id;
    state.view = 'tree';
    state.query = '';
  }
  render();
}
export function pick(id: string) {
  if (!state.D.origin.has(id)) return;
  const oldWidth = dims().w;
  state.selected = id;
  state.openPanel = true;
  state.pane = 'Facts';
  panel();
  if (state.view === 'tree') {
    selectOnMap(id, oldWidth);
  } else register();
}
let pageIndex = 0,
  previousList = '';
export function turnPage(direction: number) {
  pageIndex += direction;
  register();
  $('register').scrollTop = 0;
}
export function register() {
  const box = $('register'),
    scroll = box.scrollTop;
  if (state.view === 'sources') {
    const src = rec(state.sourceId);
    box.innerHTML =
      '<div class="pageHead"><div><h1>Sources</h1>' +
      notice(
        count(state.D.sources.length, 'source', 'sources') +
          ' · ' +
          count([...state.D.citations.values()].flat().length, 'citation', 'citations'),
      ) +
      '</div></div>' +
      (state.D.sources.length
        ? '<div class="sources">' +
          state.D.sources
            .map(
              (s) =>
                '<button data-act="source" data-id="' +
                esc(s.id) +
                '" class="source ' +
                (s === src ? 'chosen' : '') +
                '">' +
                ico('book', 22) +
                '<span><b>' +
                esc(v(s, 'TITL') || s.id) +
                '</b><small>' +
                esc(
                  [v(s, 'AUTH'), count(state.D.citations.get(s.id)?.length || 0, 'citation', 'citations')]
                    .filter(Boolean)
                    .join(' · '),
                ) +
                '</small></span>' +
                ico('right') +
                '</button>',
            )
            .join('') +
          '</div>'
        : notice('No separate source records in this tree.'));
    if (src) {
      box.innerHTML +=
        '<div class="sheet"><h2>' +
        esc(v(src, 'TITL') || src.id) +
        '</h2>' +
        notice([v(src, 'AUTH'), v(src, '_TYPE'), v(src, '_MEDI')].filter(Boolean).join(' · ')) +
        '<p class="prose">' +
        esc(clean(lines(get(src, 'TEXT')))) +
        '</p>' +
        sectionHead('Citations') +
        (state.D.citations.get(src.id) || [])
          .map(({ p, a }) =>
            rowPerson(
              p,
              [v(a, 'PAGE'), v(get(a, 'DATA'), 'DATE')].filter(Boolean).join(' · '),
              'goto',
              ico('right', 16),
            ),
          )
          .join('') +
        rawBlock(src) +
        '</div>';
    }
  } else {
    const matches = matching(state.query);
    const arr = state.D.people.filter(
      (p) =>
        matches(p) &&
        (state.filterMode === 'All' ||
          (state.filterMode === 'Unlinked'
            ? isSolo(p)
            : state.filterMode === 'With photos'
              ? !!portrait(p)
              : !!get(p, 'DEAT'))),
    );
    arr.sort(
      state.sortMode === 'Birth year'
        ? (a, b) =>
            Number(year(dateOf(a, 'BIRT')) || 9999) - Number(year(dateOf(b, 'BIRT')) || 9999) || alpha(a, b)
        : state.sortMode === 'Record ID'
          ? (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })
          : alpha,
    );
    const signature = JSON.stringify([state.db.active, state.filterMode, state.query, state.sortMode]);
    if (signature !== previousList) {
      pageIndex = 0;
      previousList = signature;
    }
    const pageSize = 100;
    pageIndex = Math.max(0, Math.min(pageIndex, Math.ceil(arr.length / pageSize) - 1));
    const pageStart = pageIndex * pageSize;
    const pagination =
      arr.length <= pageSize
        ? ''
        : '<div class="pageNav">' +
          (pageIndex ? btn('prevPage', 'Previous') : '') +
          '<span>' +
          (pageStart + 1) +
          '–' +
          Math.min(pageStart + pageSize, arr.length) +
          ' of ' +
          arr.length +
          '</span>' +
          (pageStart + pageSize < arr.length ? btn('nextPage', 'Next') : '') +
          '</div>';
    const options = (items: string[], active: string) =>
      items.map((o) => '<option ' + (o === active ? 'selected' : '') + '>' + o + '</option>').join('');
    box.innerHTML =
      '<div class="pageHead"><div><h1>People</h1>' +
      notice(arr.length + ' of ' + state.D.people.length + ' people') +
      '</div>' +
      btn('add', 'Add person', 'plus', 'primary') +
      '</div><div class="filters"><select id="filter" aria-label="Filter people">' +
      options(['All', 'Unlinked', 'With photos', 'Deceased'], state.filterMode) +
      '</select><select id="sort" aria-label="Sort people">' +
      options(['Name', 'Birth year', 'Record ID'], state.sortMode) +
      '</select></div>' +
      pagination +
      '<div class="sheet directory">' +
      arr
        .slice(pageStart, pageStart + pageSize)
        .map(
          (p) =>
            '<button class="personRow ' +
            (state.selected === p.id && state.openPanel ? 'chosen' : '') +
            '" data-act="select" data-id="' +
            esc(p.id) +
            '">' +
            profileImage(p) +
            '<span><b>' +
            esc(label(p)) +
            '</b><small>' +
            esc([p.id, sexLabel(p), isSolo(p) ? 'Unlinked' : ''].filter(Boolean).join(' · ')) +
            '</small></span><span class="rowFact">' +
            esc(lifespan(p)) +
            '<small>' +
            esc(v(get(p, 'BIRT'), 'PLAC')) +
            '</small></span>' +
            ico('right', 15) +
            '</button>',
        )
        .join('') +
      (arr.length ? '' : notice('No people match the current filters.')) +
      '</div>' +
      pagination;
  }
  box.scrollTop = scroll;
}
export const tagNames: Record<string, string> = {
  BIRT: 'Birth',
  DEAT: 'Death',
  BURI: 'Burial',
  BAPM: 'Baptism',
  RESI: 'Residence',
  MARR: 'Marriage',
  DIV: 'Divorce',
  OCCU: 'Occupation',
  EDUC: 'Education',
  CHR: 'Christening',
  EMIG: 'Emigration',
  IMMI: 'Immigration',
  CENS: 'Census',
  RELI: 'Religion',
  EVEN: 'Event',
  FACT: 'Fact',
};
export function rawBlock(n: GedNode) {
  return (
    '<details><summary>GEDCOM record · ' +
    esc(n.id) +
    '</summary><pre>' +
    esc(serialize([n]).trim()) +
    '</pre></details>'
  );
}
export function noteText(n: GedNode) {
  return all(n, 'NOTE')
    .map((o) => clean(lines(rec(unref(o.val)) || o)))
    .filter(Boolean)
    .join('\n');
}
export function fact(a: GedNode, extra = '') {
  const addr = get(a, 'ADDR');
  const parts = unique(
    [
      extra,
      a.val === 'Y' ? '' : a.val,
      v(a, 'DATE'),
      v(a, 'PLAC'),
      lines(addr),
      ...(addr?.c.map((x) => lines(x)) || []),
      v(a, 'EMAIL'),
      v(a, 'PHON'),
      noteText(a),
    ].filter(Boolean),
  );
  return (
    '<div class="fact"><b>' +
    esc(v(a, 'TYPE') || tagNames[a.t] || a.t) +
    '</b>' +
    parts.map((s) => '<div>' + esc(s) + '</div>').join('') +
    '</div>'
  );
}
export function facts(p: GedNode) {
  const list = p.c
    .filter((a) => Object.hasOwn(tagNames, a.t))
    .filter(
      (a) =>
        !(a.t === 'RESI' && v(get(a, 'ADDR'), 'ADR1') === 'Email' && contact(p, 'EMAIL') && a.c.length === 1),
    )
    .map((a) =>
      a.t === 'RESI' && v(a, 'EMAIL') && a.c.length === 1
        ? '<div class="fact"><b>Email</b><div>' + esc(v(a, 'EMAIL')) + '</div></div>'
        : fact(a),
    );
  for (const i of state.D.unions.get(p.id)!) {
    const f = fam(i);
    for (const a of f.f.c.filter((a) => Object.hasOwn(tagNames, a.t)))
      list.push(
        fact(
          a,
          f.parents
            .filter((id) => id !== p.id)
            .map((id) => label(rec(id)))
            .join(', '),
        ),
      );
  }
  const notes = noteText(p);
  return (
    (nick(p) ? sectionHead('Married name') + esc(nick(p)) : '') +
    '<div class="timeline">' +
    (list.join('') || notice('No events recorded yet.')) +
    '</div>' +
    (notes ? sectionHead('Notes') + '<p class="prose">' + esc(notes) + '</p>' : '') +
    rawBlock(p)
  );
}
export function familyPanel(p: GedNode) {
  let html = '';
  for (const [name, ids] of Object.entries(relativesOf(p.id))) {
    if (ids.length)
      html += sectionHead(name) + ids.map((id) => rowPerson(rec(id), '', 'goto', ico('right', 14))).join('');
  }
  if (!html) html += notice('No family links recorded.');
  for (const id of unique([...state.D.origin.get(p.id)!, ...state.D.unions.get(p.id)!])) {
    const f = fam(id);
    html +=
      sectionHead('Family ' + id, btn('editFamily', 'Manage', 'edit', 'subtle', id)) +
      '<p class="muted">' +
      esc(f.parents.map((i) => label(rec(i))).join(' & ') || 'Parents not listed') +
      '</p>' +
      f.f.c
        .filter((a) => Object.hasOwn(tagNames, a.t))
        .map((a) => fact(a))
        .join('') +
      rawBlock(f.f);
  }
  return html;
}
export function recordsPanel(p: GedNode) {
  const photos = unique(
    media(p)
      .map(mediaKey)
      .filter((k) => k !== null),
  );
  const cites = all(p, 'SOUR');
  return (
    attachmentPanel(p) +
    (photos.length
      ? sectionHead('Photographs') +
        '<div class="photos">' +
        photos
          .map(
            (k) =>
              '<button data-act="photo" data-id="' +
              esc(k) +
              '"><img alt="Open photograph" src="' +
              imageURL(k) +
              '"></button>',
          )
          .join('') +
        '</div>'
      : '') +
    (media(p).length > photos.length
      ? notice(
          count(media(p).length, 'photo reference', 'photo references') + ' · ' + photos.length + ' embedded',
        )
      : '') +
    sectionHead('Sources') +
    (cites
      .map((a) => {
        const s = rec(unref(a.val)),
          data = get(a, 'DATA');
        return (
          '<div class="cite">' +
          (s ? btn('source', v(s, 'TITL') || s.id, 'book', 'subtle', s.id) : esc(a.val)) +
          '<div>' +
          esc(v(a, 'PAGE')) +
          '</div>' +
          notice(
            [v(a, 'EVEN'), v(data, 'DATE'), clean(lines(get(data, 'TEXT')))].filter(Boolean).join(' · '),
          ) +
          '</div>'
        );
      })
      .join('') || notice('No source citations.')) +
    rawBlock(p)
  );
}
export function panel() {
  const aside = $('inspector'),
    p = rec(state.selected);
  aside.hidden = !state.openPanel || !p || state.view === 'sources';
  if (aside.hidden) {
    aside.innerHTML = '';
    return;
  }
  aside.innerHTML =
    '<div class="profileTop"><span class="identifier">' +
    esc(p.id) +
    '</span><div>' +
    btn('edit', 'Edit', 'edit', 'subtle') +
    btn('more', '', 'dots', '', '', 'More person options') +
    btn('closePanel', '', 'x', '', '', 'Close details') +
    '</div></div>' +
    '<div class="detailsScroll"><div class="profile">' +
    (portrait(p)
      ? '<button class="portrait" data-act="photo" data-id="' +
        esc(mediaKey(portrait(p))) +
        '" title="Open photograph">' +
        profileImage(p, true) +
        '</button>'
      : profileImage(p, true)) +
    '<h2>' +
    esc(label(p)) +
    '</h2><p class="lifespan">' +
    esc([sexLabel(p), lifespan(p)].filter(Boolean).join(' · ')) +
    '</p>' +
    '<div class="personTools">' +
    btn('relative', 'Add relative', 'plus', 'primary') +
    btn('focus', state.view === 'tree' ? 'Focus' : 'Show tree', 'center', 'outline') +
    '</div></div>' +
    '<div class="tabs">' +
    ['Facts', 'Family', 'Records']
      .map((t) => btn('pane', t, '', state.pane === t ? 'current' : '', t))
      .join('') +
    '</div><div class="tabBody">' +
    (state.pane === 'Facts' ? facts(p) : state.pane === 'Family' ? familyPanel(p) : recordsPanel(p)) +
    '</div></div>';
}
export function render(preserve = false) {
  $('welcome').hidden = true;
  $('app').hidden = false;
  dismiss();
  header();
  panel();
  $('register').hidden = state.view === 'tree';
  for (const id of ['viewTools', 'mapTools', 'canvas']) $(id).hidden = state.view !== 'tree';
  if (state.view === 'tree') draw(!preserve);
  else register();
}
