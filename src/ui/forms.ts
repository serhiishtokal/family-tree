import { tr } from '../core/language';
import { availableParents, roleTitle, type ParentRole } from '../core/parents';
import type { GedNode, MaybeNode } from '../core/gedcom';
import {
  parse,
  index,
  newGed,
  node,
  get,
  given,
  surname,
  nick,
  v,
  dateOf,
  addressOf,
  contact,
  lines,
  put,
  all,
  ptr,
  unref,
  label,
  alpha,
  lifespan,
  unique,
} from '../core/gedcom';
import { freshKey, closeModal, notify, modal, field, notice, grid, choose, memo } from './controls';
import { openTree, state, fam, editable, relativesOf, rec } from '../core/session';
import { render } from './view';
import { transact } from './transactions';
import { profileImage, media, mediaKey, imageURL, photoBlob } from '../media/photos';
import { esc, $ } from './dom';
import { download, fileName, checkPhoto } from './files';
export function addTree(name: string, ged: string) {
  const entries = parse(ged),
    data = index(entries);
  const next = { key: freshKey(), name, ged, home: data.people[0]?.id || '', attachments: [] };
  openTree(next);
  if (innerWidth < 740) state.openPanel = false;
  closeModal();
  render();
  notify(
    data.missing
      ? tr('Imported with ') + data.missing + tr(' unresolved family references.')
      : tr('Opened ') + name,
  );
}
export function nameTree(rename: boolean) {
  modal(
    rename ? tr('Rename tree') : tr('Create a tree'),
    field('title', tr('Tree name'), rename ? state.tree.name : '', '', 'required maxlength="100"') +
      notice(
        rename
          ? tr('This name appears in the tree menu.')
          : tr('Choose Export archive to save all trees, photos and attachments in one .familytree file.'),
      ),
    rename ? tr('Rename') : tr('Create tree'),
    (f) => {
      if (!f.title.trim()) throw Error('Enter a tree name.');
      if (rename)
        transact(
          () => {
            state.tree.name = f.title.trim();
          },
          tr('Tree renamed'),
          false,
        );
      else addTree(f.title.trim(), newGed());
    },
  );
}
export function newRecord(tag: string, prefix: string) {
  let i = 1;
  // A new record must not accidentally resolve an unrelated missing family reference.
  const reserved = new Set<string>();
  if (state.D.missing) {
    for (const record of state.records)
      for (const link of record.c)
        if (['FAMC', 'FAMS', 'CHIL', 'HUSB', 'WIFE'].includes(link.t)) reserved.add(unref(link.val));
  }
  while (state.D.byId.has(prefix + i) || reserved.has(prefix + i)) i++;
  const r = node(tag, '', prefix + i);
  state.records.splice(state.records.length - 1, 0, r);
  return r;
}
export function dateInput(s: string) {
  const m = s.trim().match(/^(\d{4})-(\d\d)-(\d\d)$/),
    months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
  if (m && months[Number(m[2]) - 1] && +m[3] > 0 && +m[3] <= 31)
    return +m[3] + ' ' + months[Number(m[2]) - 1] + ' ' + m[1];
  return s.trim();
}
export function fieldsPerson(p: MaybeNode) {
  const died = !!get(p, 'DEAT'),
    bur = get(p, 'BURI');
  return (
    grid(field('given', tr('Given names'), given(p)) + field('surname', tr('Family name'), surname(p))) +
    grid(
      field('married', tr('Married name'), nick(p)) +
        choose(
          'sex',
          tr('Sex'),
          [
            ['U', tr('Unspecified')],
            ['F', tr('Female')],
            ['M', tr('Male')],
          ],
          v(p, 'SEX') || 'U',
        ),
    ) +
    grid(
      field('born', tr('Birth date'), dateOf(p, 'BIRT'), tr('e.g. 3 MAY 1950')) +
        field('birthPlace', tr('Birthplace'), v(get(p, 'BIRT'), 'PLAC')),
    ) +
    '<label class="inline"><input name="died" id="died" type="checkbox" ' +
    (died ? 'checked' : '') +
    '>' +
    tr('Deceased') +
    '</label><div id="deathFields" ' +
    (!died ? 'hidden' : '') +
    '>' +
    grid(
      field('death', tr('Death date'), dateOf(p, 'DEAT')) +
        field('deathPlace', tr('Place of death'), v(get(p, 'DEAT'), 'PLAC')),
    ) +
    grid(
      field('buried', tr('Burial date'), v(bur, 'DATE')) +
        field('burialPlace', tr('Burial place'), v(bur, 'PLAC')),
    ) +
    '</div>' +
    '<details><summary>' +
    tr('Contact and notes') +
    '</summary>' +
    grid(
      field('address', tr('Address'), addressOf(p)) +
        field('email', tr('Email'), v(contact(p, 'EMAIL'), 'EMAIL')),
    ) +
    memo('note', tr('Notes'), lines(get(p, 'NOTE'))) +
    '</details>'
  );
}
export function setEvent(p: GedNode, t: string, date: string, place: string, keep = false) {
  const e = get(p, t);
  if (!date && !place && !keep && !e) return;
  if (e && v(e, 'DATE') === date && v(e, 'PLAC') === place) return;
  const x = e || put(p, t, '', true)!;
  put(x, 'DATE', dateInput(date));
  put(x, 'PLAC', place.trim());
  if (keep && !date && !place && !x.val) x.val = 'Y';
  if (!keep && !x.c.length && !x.val) p.c.splice(p.c.indexOf(x), 1);
}
export function updatePerson(p: GedNode, f: Record<string, string>) {
  const first = f.given.trim(),
    last = f.surname.trim();
  if (!first && !last && !get(p, 'NAME')) throw Error('Enter a given name or family name.');
  if (first.includes('/') || last.includes('/'))
    throw Error('Slashes separate family names in GEDCOM. Enter names without slashes.');
  if (first !== given(p) || last !== surname(p) || !get(p, 'NAME')) {
    const n = put(p, 'NAME', (first + ' /' + last + '/').trim(), true)!;
    put(n, 'GIVN', first);
    put(n, 'SURN', last);
  }
  put(get(p, 'NAME')!, '_MARNM', f.married.trim());
  put(p, 'SEX', f.sex);
  setEvent(p, 'BIRT', f.born, f.birthPlace);
  if (f.died) {
    put(p, '_FT_LIVING', '');
    setEvent(p, 'DEAT', f.death, f.deathPlace, true);
    setEvent(p, 'BURI', f.buried, f.burialPlace);
  } else if (get(p, 'DEAT')) {
    put(p, 'DEAT', '');
    put(p, 'BURI', '');
  }
  const newResidence = () => {
    const r = node('RESI');
    p.c.push(r);
    return r;
  };
  if (f.address !== addressOf(p)) {
    const r = contact(p, 'ADDR') || newResidence(),
      addr = get(r, 'ADDR');
    if (!f.address) put(r, 'ADDR', '');
    else if (!addr) put(put(r, 'ADDR', '', true)!, 'ADR1', f.address);
    else if (get(addr, 'ADR1')) put(addr, 'ADR1', f.address);
    else put(r, 'ADDR', f.address);
  }
  if (f.email !== v(contact(p, 'EMAIL'), 'EMAIL')) {
    const emailRecord = contact(p, 'EMAIL') || newResidence();
    put(emailRecord, 'EMAIL', f.email.trim());
    if (!f.email.trim()) {
      const placeholder = all(p, 'RESI').find((n) => v(get(n, 'ADDR'), 'ADR1') === 'Email');
      if (placeholder) put(placeholder, 'ADDR', '');
    }
  }
  for (const r of all(p, 'RESI')) {
    if (!r.c.length && !r.val) p.c.splice(p.c.indexOf(r), 1);
  }
  if (lines(get(p, 'NOTE')) !== f.note) put(p, 'NOTE', f.note);
}
export function parentCycle(parent: string, child: string) {
  const seen = new Set(),
    pending = [child];
  while (pending.length) {
    const id = pending.pop()!;
    if (id === parent) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const fi of state.D.unions.get(id) || []) pending.push(...fam(fi).kids);
  }
  return false;
}
export function addToFamily(group: GedNode, p: GedNode, child: boolean, role?: ParentRole) {
  const back = child ? 'FAMC' : 'FAMS',
    members = group.c.filter((a) => ['CHIL', 'HUSB', 'WIFE'].includes(a.t));
  if (members.some((a) => a.val === ptr(p.id)))
    throw Error('This person is already a member of that family.');
  // Include links that are present only on the person in an imported tree.
  const indexed = state.D.family.get(group.id);
  const kids = indexed?.kids ?? members.filter((a) => a.t === 'CHIL').map((a) => unref(a.val));
  const parents = indexed?.parents ?? members.filter((a) => a.t !== 'CHIL').map((a) => unref(a.val));
  if (child && (all(p, 'FAMC').length || state.D.origin.get(p.id)?.length))
    throw Error('This person already has parents recorded. Manage their family links first.');
  if (!child && (parents.length >= 2 || members.filter((a) => a.t !== 'CHIL').length >= 2))
    throw Error('Both parent slots are occupied.');
  if ((child ? parents : kids).some((a) => (child ? parentCycle(a, p.id) : parentCycle(p.id, a))))
    throw Error('This would make a person their own ancestor.');
  const preferred =
    role === 'mother' ? 'WIFE' : role === 'father' ? 'HUSB' : v(p, 'SEX') === 'F' ? 'WIFE' : 'HUSB';
  const tag = child ? 'CHIL' : get(group, preferred) ? (preferred === 'WIFE' ? 'HUSB' : 'WIFE') : preferred;
  const a = node(tag, ptr(p.id));
  const idx = group.c.findIndex((x) =>
    child ? !['HUSB', 'WIFE', 'CHIL'].includes(x.t) : !['HUSB', 'WIFE'].includes(x.t),
  );
  if (idx < 0) group.c.push(a);
  else group.c.splice(idx, 0, a);
  p.c.push(node(back, ptr(group.id)));
}
export function linkRelative(p: GedNode, kind: string, fid: string, anchor: string, role?: ParentRole) {
  const self = editable(anchor);
  if (self.id === p.id) throw Error('Choose a different person.');
  const known = relativesOf(self.id);
  if (Object.values(known).some((a) => a.includes(p.id)))
    throw Error('These people are already directly related. Check their family records.');
  if (kind === 'partner' && (parentCycle(self.id, p.id) || parentCycle(p.id, self.id)))
    throw Error('An ancestor and descendant cannot be linked as partners here.');
  const selfIsChild = kind === 'parent' || kind === 'sibling';
  if (kind === 'parent') {
    const family = fid ? fam(fid) : undefined;
    const slots = availableParents(state.D, anchor, family);
    if (!slots.length || (role && !slots.includes(role)) || (!fid && state.D.origin.get(anchor)?.length))
      throw Error('This parent slot is unavailable. Check the family links.');
    if (fid && !family?.kids.includes(anchor)) throw Error('Choose a family of the selected child.');
    if (role && v(p, 'SEX') === (role === 'father' ? 'F' : 'M'))
      throw Error('Choose a matching parent or use Add relative.');
  }
  const group = fid ? editable(fid) : newRecord('FAM', 'F');
  if (!fid) addToFamily(group, self, selfIsChild);
  if (fid && kind === 'parent') {
    if (!all(self, 'FAMC').some((n) => unref(n.val) === fid)) self.c.push(node('FAMC', ptr(fid)));
    if (!all(group, 'CHIL').some((n) => unref(n.val) === anchor)) group.c.push(node('CHIL', ptr(anchor)));
    const other = fam(fid).parents[0];
    if (other) {
      // A prior sex edit can leave the single parent's GEDCOM role out of date.
      const firstTag = role === 'father' || v(rec(other), 'SEX') === 'F' ? 'WIFE' : 'HUSB';
      const link = get(group, 'HUSB') ?? get(group, 'WIFE');
      if (!link) group.c.unshift(node(firstTag, ptr(other)));
      else if (role) link.t = firstTag;
    }
  }
  addToFamily(group, p, kind === 'child' || kind === 'sibling', role);
}
export function familyChoices(kind: string, anchor: string) {
  const isBirth = kind === 'parent' || kind === 'sibling';
  const fs = (isBirth ? state.D.origin : state.D.unions).get(anchor)!.map(fam);
  const opts = fs
    .filter((f) =>
      kind === 'parent'
        ? availableParents(state.D, anchor, f).length > 0
        : kind !== 'partner' || f.parents.length < 2,
    )
    .map((f) => [
      f.id,
      f.id + ' · ' + (f.parents.map((i) => label(rec(i))).join(' & ') || tr('Parents not listed')),
    ]);
  if (!isBirth || (fs.length === 0 && (kind !== 'parent' || availableParents(state.D, anchor).length)))
    opts.push(['', fs.length ? tr('New family') : tr('Create family link')]);
  return opts;
}
export function personForm(kind: string, anchor = state.selected, initial = 'child') {
  const edit = kind === 'edit',
    relative = kind === 'relative',
    p = edit ? rec(anchor) : null;
  const role = initial === 'father' || initial === 'mother' ? initial : undefined;
  const relation = role ? 'parent' : initial;
  const quick = role ? tr(roleTitle[role]) : '';
  const choices = [
    ['child', tr('Child')],
    ['parent', tr('Parent')],
    ['partner', tr('Partner')],
    ['sibling', tr('Sibling')],
  ].filter(([key]) => !relative || familyChoices(key, anchor).length);
  const existing = relative
    ? state.D.people
        .filter((p) => p.id !== anchor && (!role || v(p, 'SEX') !== (role === 'father' ? 'F' : 'M')))
        .sort(alpha)
    : [];
  const rel = relative
    ? '<div class="relatedTo">' +
      profileImage(rec(anchor)) +
      '<span>' +
      tr('Relative of ') +
      '<b>' +
      esc(label(rec(anchor))) +
      '</b></span></div>' +
      grid(
        (role
          ? '<input type="hidden" name="kind" id="f_kind" value="parent">'
          : choose('kind', tr('Relationship'), choices, relation)) +
          choose(
            'which',
            tr('Person'),
            [['new', tr('New person')], ...(existing.length ? [['existing', tr('Existing person')]] : [])],
            'new',
          ),
      ) +
      '<div id="families"></div><div id="existing" hidden>' +
      choose(
        'person',
        tr('Choose a person'),
        [
          ['', tr('Select a person…')],
          ...existing.map((p) => [p.id, [label(p), lifespan(p), p.id].filter(Boolean).join(' · ')]),
        ],
        '',
      ) +
      '</div>'
    : '';
  modal(
    edit ? tr('Edit person') : relative ? quick || tr('Add relative') : tr('Add person'),
    rel +
      '<div id="personalFields">' +
      fieldsPerson(p) +
      '</div>' +
      (!edit && !relative && state.D.people.length
        ? notice(tr('This creates a separate person. Use Add relative on a profile to connect people.'))
        : ''),
    edit ? tr('Apply changes') : relative ? quick || tr('Add relative') : tr('Add person'),
    (f) => {
      const linked = relative && f.which === 'existing';
      if (linked && !f.person) throw Error('Select the existing person to link.');
      if (role) f.sex = role === 'father' ? 'M' : 'F';
      if (!linked && !f.given.trim() && !f.surname.trim() && (!p || given(p) || surname(p)))
        throw Error('Enter a given name or family name.');
      transact(
        () => {
          const item = linked ? editable(f.person) : edit ? editable(anchor) : newRecord('INDI', 'I');
          if (!linked) updatePerson(item, f);
          if (relative) linkRelative(item, f.kind, f.family, anchor, role);
          if (!state.tree.home) state.tree.home = item.id;
          if (!edit) {
            state.focus = relative ? anchor : item.id;
            state.selected = item.id;
            state.view = 'tree';
            state.query = '';
            if (!relative) state.mode = 'family';
            state.openPanel = innerWidth >= 740;
            state.pane = 'Facts';
          }
        },
        edit ? tr('Changes applied') : linked ? tr('Relative linked') : tr('Person added'),
        !edit || v(p, 'SEX') !== f.sex,
      );
    },
  );
  $('died').onchange = () => ($('deathFields').hidden = !$('died').checked);
  if (relative) {
    if (role) {
      const control = $('f_sex');
      control.value = role === 'father' ? 'M' : 'F';
      control.disabled = true;
    }
    const showShared = () => {
      const family = $('f_family').value;
      const siblings = family ? fam(family).kids.filter((id) => id !== anchor) : [];
      $('sharedParent').textContent =
        $('f_kind').value === 'parent' && siblings.length
          ? tr('This parent will also be linked to ') + siblings.map((id) => label(rec(id))).join(', ') + '.'
          : '';
    };
    const updateFamily = () => {
      $('families').innerHTML =
        choose('family', tr('Family'), familyChoices($('f_kind').value, anchor), '__') +
        '<p class="note sharedParent" id="sharedParent"></p>';
      $('f_family').onchange = showShared;
      showShared();
    };
    const update = () => {
      const useOld = $('f_which').value === 'existing';
      $('existing').hidden = !useOld;
      $('personalFields').hidden = useOld;
    };
    $('f_kind').onchange = updateFamily;
    updateFamily();
    $('f_which').onchange = update;
    update();
    if (role) $('f_given').focus({ preventScroll: true });
  }
}

export function removeLink(group: GedNode, id: string) {
  const member = group.c.find((a) => ['CHIL', 'HUSB', 'WIFE'].includes(a.t) && a.val === ptr(id));
  if (!member) throw Error('This link is incomplete. Check the original family record.');
  const back = member.t === 'CHIL' ? 'FAMC' : 'FAMS',
    p = editable(id);
  p.c = p.c.filter((a) => !(a.t === back && a.val === ptr(group.id)));
  group.c = group.c.filter((a) => a !== member);
  const members = group.c.filter((a) => ['CHIL', 'HUSB', 'WIFE'].includes(a.t));
  if (members.length <= 1) {
    for (const a of members) {
      const key = unref(a.val);
      if (!state.D.byId.has(key)) continue;
      const left = editable(key);
      if (left) left.c = left.c.filter((x) => !(['FAMC', 'FAMS'].includes(x.t) && x.val === ptr(group.id)));
    }
    state.records.splice(state.records.indexOf(group), 1);
  }
}
export function familyForm(id: string) {
  const group = fam(id),
    m = get(group.f, 'MARR');
  const members = [...group.parents, ...group.kids];
  const list = members
    .map(
      (i) =>
        '<div class="member">' +
        profileImage(rec(i)) +
        '<span><b>' +
        esc(label(rec(i))) +
        '</b><small>' +
        (group.kids.includes(i) ? tr('Child') : tr('Parent / partner')) +
        '</small></span><button type="button" class="dangerText unlink" data-member="' +
        esc(i) +
        '">' +
        tr('Unlink') +
        '</button></div>',
    )
    .join('');
  modal(
    tr('Family ') + id,
    list +
      '<hr>' +
      grid(
        field('date', tr('Marriage date'), v(m, 'DATE')) + field('place', tr('Marriage place'), v(m, 'PLAC')),
      ) +
      memo('note', tr('Marriage notes'), lines(get(m, 'NOTE'))),
    tr('Apply changes'),
    (f) =>
      transact(
        () => {
          if (m || f.date || f.place || f.note) {
            const mutable = editable(id);
            const x = get(mutable, 'MARR') || put(mutable, 'MARR', '', true)!;
            put(x, 'DATE', dateInput(f.date));
            put(x, 'PLAC', f.place.trim());
            put(x, 'NOTE', f.note);
          }
        },
        tr('Family updated'),
        false,
      ),
  );
  for (const b of $('dialog').querySelectorAll<HTMLButtonElement>('.unlink')) {
    b.onclick = () => {
      const i = b.dataset.member!;
      modal(
        tr('Unlink person'),
        notice(
          tr('Remove ') +
            label(rec(i)) +
            tr(' from family ') +
            id +
            tr('? Their individual profile will stay in the tree.') +
            (members.length === 2 ? tr(' The family record and its events will also be removed.') : ''),
        ),
        tr('Unlink'),
        () =>
          transact(() => {
            removeLink(editable(id), i);
            state.focus = state.selected;
          }, tr('Family link removed')),
      );
    };
  }
}
export function deletePerson() {
  const p = rec(state.selected);
  modal(
    tr('Delete person'),
    notice(
      tr('Remove ') +
        label(p) +
        tr(
          ', their attachments and family links from this copy? Family records with fewer than two members after removal will also be removed. The original file stays unchanged.',
        ),
    ),
    tr('Delete person'),
    () => {
      transact(() => {
        for (const id of unique([
          ...state.D.origin.get(state.selected)!,
          ...state.D.unions.get(state.selected)!,
        ]))
          removeLink(editable(id), state.selected);
        state.tree.attachments = state.tree.attachments.filter((a) => a.person !== p.id);
        state.records.splice(
          state.records.findIndex((n) => n.id === p.id),
          1,
        );
        if (state.tree.home === p.id) state.tree.home = '';
        state.selected = state.focus = state.tree.home || state.D.people.find((x) => x.id !== p.id)?.id || '';
        state.openPanel = !!state.selected;
        state.pane = 'Facts';
      }, tr('Person removed'));
    },
  );
}
export function photoModal(k: string) {
  const p = rec(state.selected),
    o = media(p).find((o) => mediaKey(o) === k && v(o, 'TITL'));
  modal(
    v(o, 'TITL') || label(p),
    '<img class="fullPhoto" src="' +
      imageURL(k) +
      '" alt="' +
      tr('Family photograph') +
      '">' +
      notice(tr('Original image · ') + Math.round(state.db.binaries[k].bytes.length / 1024) + tr(' KB')),
    tr('Save image'),
    () => {
      const ext = state.db.binaries[k].type.split('/')[1];
      download(photoBlob(state.db.binaries[k]), fileName(label(p)) + '.' + ext);
      closeModal();
    },
    'lightbox',
  );
}
export function addPhoto(anchor = state.selected) {
  modal(
    tr('Add a portrait'),
    '<label>' +
      tr('Choose an image') +
      '<input id="upload" type="file" accept="image/jpeg,image/png,image/webp" required></label>' +
      notice(
        tr('The .familytree file and standalone HTML will include the photo. GEDCOM stores its file name.'),
      ),
    tr('Add portrait'),
    async () => {
      const file = $('upload').files?.[0];
      if (!file || !['image/jpeg', 'image/webp', 'image/png'].includes(file.type))
        throw Error('Choose a JPEG, PNG or WebP image.');
      const k = freshKey(),
        data = { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type };
      await checkPhoto(data);
      if (!$('dialog').open || !document.getElementById('upload') || $('upload').files?.[0] !== file) return;
      transact(
        () => {
          const p = editable(anchor),
            o = node('OBJE'),
            fileRef = k + '-' + fileName(file.name);
          state.db.binaries = { ...state.db.binaries, [k]: data };
          state.db.pics = { ...state.db.pics, [fileRef]: k };
          put(o, 'FILE', fileRef);
          put(o, 'FORM', file.type.slice(6));
          put(o, '_PERSONALPHOTO', 'Y');
          put(o, 'TITL', fileName(file.name));
          for (const old of all(p, 'OBJE')) {
            put(old, '_PRIM', '');
            put(old, '_PERSONALPHOTO', '');
          }
          p.c.push(o);
        },
        tr('Portrait added'),
        false,
      );
    },
  );
}
