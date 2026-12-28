import { tr } from '../core/language';
import { seal, unlock, useKey } from './password';
import type { Photo, Library, Bytes } from '../core/library';
import type { GedNode } from '../core/gedcom';
import { $, messageOf, esc } from './dom';
import { state, flush, switchTree, historyStack } from '../core/session';
import { archiveSuffix, archiveName } from '../formats/names';
import { notify, ico, modal, notice, closeModal, showError, count, field } from './controls';
import { parse, index } from '../core/gedcom';
import { archiveJob } from '../formats/client';
import { header, render } from './view';
import { photoBlob, resetPhotos } from '../media/photos';
import { addTree } from './forms';
// Capture the pristine shell before installing listeners or showing the welcome screen.
const slot = $('data');
let embedded = slot.textContent.trim();
slot.textContent = '__FAMILY_LIBRARY__';
const template = '<!doctype html>\n' + document.documentElement.outerHTML;
slot.textContent = '';
export function startFiles() {
  $('archiveFile').onchange = () => {
    const file = $('archiveFile').files?.[0];
    $('archiveFile').value = '';
    if (file) loadArchive(file);
  };
  document.addEventListener('dragover', (e) => {
    if (document.body.classList.contains('in-studio') || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    if (!state.tree.key && !$('dialog').open) $('welcome').classList.add('dragging');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $('welcome').classList.remove('dragging');
  });
  document.addEventListener('drop', (e) => {
    if (document.body.classList.contains('in-studio') || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    $('welcome').classList.remove('dragging');
    if ($('dialog').open) return;
    const files = e.dataTransfer.files;
    if (files.length === 1 && archiveSuffix.test(files[0].name)) loadArchive(files[0]);
    else notify(tr('Drop one .familytree file here. Attach other files from a person’s Records tab.'));
  });
  $('welcomeLogo').innerHTML = ico('leaf', 32);
  $('welcome').hidden = false;
  if (embedded) loadArchive(null);
}
export function fileName(s: string) {
  return (
    String(s)
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
      .trim()
      .slice(0, 130) || 'Family'
  );
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 90000);
}

let dataFileName = '';
export function archivePayload(): Library {
  flush();
  const pics = Object.create(null),
    binaries = Object.create(null);
  for (const entry of state.db.trees) {
    const collect = (n: GedNode) => {
      if (n.t === 'FILE' && Object.hasOwn(state.db.pics, n.val)) {
        const k = state.db.pics[n.val];
        pics[n.val] = k;
        binaries[k] = state.db.binaries[k];
      }
      n.c.forEach(collect);
    };
    (entry === state.tree ? state.records : parse(entry.ged)).forEach(collect);
  }
  return { active: state.db.active, trees: state.db.trees, pics, binaries };
}
export function bytesFromBase64(text: string) {
  const raw = atob(text),
    bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
export async function htmlCopy(bytes: Bytes) {
  const uri = await new Promise<string>((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result));
    reader.onerror = () => no(Error('Could not package this file. Try Export archive.'));
    reader.readAsDataURL(new Blob([bytes], { type: 'application/zip' }));
  });
  const payload = uri.slice(uri.indexOf(',') + 1);
  return template.replace('__FAMILY_LIBRARY__', () => payload);
}
export function busy(title: string, description: string) {
  modal(title, notice(description));
  return $('form');
}
export function stillOpen(form: HTMLElement) {
  return $('dialog').open && $('form') === form;
}
export async function exportArchive(standalone = false) {
  if (!state.tree.key || $('dialog').open) return;
  const form = busy(
    standalone ? tr('Preparing standalone HTML') : tr('Preparing family archive'),
    tr('Packaging all trees, photos and attachments…'),
  );
  try {
    const bytes = await seal(await archiveJob({ action: 'write', input: archivePayload() }, form));
    const blob = standalone
      ? new Blob([await htmlCopy(bytes)], { type: 'text/html;charset=utf-8' })
      : new Blob([bytes], { type: 'application/octet-stream' });
    if (!stillOpen(form)) return;
    const name = standalone
      ? fileName(state.tree.name) + ' - Family Tree.html'
      : archiveName(dataFileName || state.tree.name);
    download(blob, name);
    closeModal();
    state.dirty = false;
    header();
    notify(tr('Download requested. Check that ') + name + tr(' was saved.'));
  } catch (err) {
    if (stillOpen(form)) showError(messageOf(err));
  }
}
export async function checkPhoto(photo: Photo) {
  const url = URL.createObjectURL(photoBlob(photo));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
  } catch {
    throw Error('A photograph could not be decoded. Check the original image.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function inspectArchive(library: Library) {
  let people = 0,
    files = 0,
    missing = 0;
  for (const t of library.trees) {
    const info = index(parse(t.ged));
    people += info.people.length;
    missing += info.missing;
    for (const a of t.attachments) {
      if (!info.origin.has(a.person)) throw Error('An attachment has no matching person in its tree.');
      files++;
    }
  }
  const images = Object.values(library.binaries);

  return { people, files, photos: images.length, missing };
}
export function installArchive(next: Library, baseName: string) {
  switchTree(next.active, next);
  if (innerWidth < 740) state.openPanel = false;
  resetPhotos();
  historyStack.length = 0;
  state.dirty = false;
  dataFileName = baseName;
  closeModal();
  render();
}
export async function loadArchive(file: File | null) {
  const form = busy(tr('Opening family archive'), tr('Checking tree records, photos and attachments…'));
  try {
    const input = file ? await file.arrayBuffer() : bytesFromBase64(embedded).buffer;
    if (!stillOpen(form)) return;
    await unlock(input, async (input, key) => {
      const form = busy(tr('Opening family archive'), tr('Checking tree records and files…'));
      try {
        const archive = await archiveJob({ action: 'read', input }, form);
        const info = await inspectArchive(archive);
        if (!stillOpen(form)) return;
        const open = () => {
          installArchive(archive, file?.name || '');
          useKey(key);
          header();
          if (info.missing) notify(tr('Opened with ') + info.missing + tr(' unresolved family references.'));
        };
        if (!state.tree.key) {
          open();
          return;
        }
        const summary =
          '<div class="archiveSummary">' +
          [
            [info.people, tr('People')],
            [info.photos, tr('Photos')],
            [info.files, tr('Files')],
          ]
            .map(([n, s]) => '<div><b>' + n + '</b><small>' + s + '</small></div>')
            .join('') +
          '</div>';
        modal(
          tr('Open another archive?'),
          '<b class="archiveName">' +
            esc(file?.name) +
            '</b>' +
            summary +
            notice(
              tr('This will replace the open trees in this tab with ') +
                count(archive.trees.length, 'tree', 'trees') +
                tr(' from the archive. Files on disk stay unchanged.'),
            ) +
            (state.dirty
              ? '<p class="archiveWarning">' +
                tr('You have unsaved changes. Cancel and export an archive first to keep them.') +
                '</p>'
              : ''),
          state.dirty ? tr('Discard changes and open') : tr('Open archive'),
          open,
        );
      } catch (e) {
        if (stillOpen(form)) showError(messageOf(e));
      }
    });
  } catch (e) {
    if (stillOpen(form)) showError(messageOf(e));
  } finally {
    embedded = '';
  }
}
export function exportGED() {
  flush();
  download(
    new Blob([state.tree.ged], { type: 'text/plain;charset=utf-8' }),
    fileName(state.tree.name) + '.ged',
  );
  notify(tr('GEDCOM includes photo references. Choose Export archive to keep the images too.'));
}
export function importFile() {
  modal(
    tr('Import GEDCOM'),
    '<label>' +
      tr('GEDCOM file') +
      '<input type="file" id="gedFile" accept=".ged,.gedcom,text/plain" required></label>' +
      field('name', tr('Tree name'), '', tr('Name for this copy'), 'required maxlength="100"') +
      notice(
        tr(
          'Imports a UTF-8 GEDCOM as a separate tree. Current trees stay intact. Photos already embedded here are reused when their file links match. No links are fetched.',
        ),
      ),
    tr('Import tree'),
    async (f) => {
      const file = $('gedFile').files?.[0];
      if (!file || !f.name.trim()) throw Error('Choose a file and enter a tree name.');
      const form = $('form');
      const bytes = await file.arrayBuffer();
      if (!stillOpen(form)) return;
      let ged;
      try {
        ged = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      } catch {
        throw Error('This file needs to be saved as UTF-8 before importing.');
      }
      addTree(f.name.trim(), ged);
    },
  );
  $('gedFile').onchange = () => {
    const f = $('gedFile').files?.[0];
    if (f) $('f_name').value = f.name.replace(/\.(ged|gedcom)$/i, '').slice(0, 100);
  };
}
export function help() {
  modal(
    tr('Using your family archive'),
    '<div class="guide"><h3>' +
      tr('Explore') +
      '</h3><p>' +
      tr(
        'Drag the canvas to move. Scroll or pinch to zoom. Select a person for their details, then choose Focus or double-click to see their family. Use the home button to return. In Entire tree, the fit button shows every branch.',
      ) +
      '</p>' +
      '<h3>' +
      tr('Find and edit') +
      '</h3><p>' +
      tr(
        'Press / to search names, places, years or IDs. In People, filter for unlinked profiles. Choose Add father or Add mother above a card, or use + for more relatives. Create a person or link an existing one. The pencil edits a profile and the camera adds a portrait. Open Family and choose Manage to change a marriage or remove a link. Use the arrow in the top bar to undo an edit.',
      ) +
      '</p>' +
      '<h3>' +
      tr('Save your changes') +
      '</h3><p>' +
      tr(
        'Choose Export archive (Ctrl + S) to download all trees, photos and attachments in one .familytree file. Check that the download finished. Next time, choose Open archive and select your latest copy. Edits stay in this tab until you export a copy.',
      ) +
      '</p>' +
      '<h3>' +
      tr('Open an archive') +
      '</h3><p>' +
      tr(
        'File → Open archive loads a .familytree file or an older .family.zip backup in place of the current archive. It leaves files on disk unchanged. File → Save standalone HTML puts the app and all your data together in a single file you can open directly.',
      ) +
      '</p>' +
      '<h3>' +
      tr('Attach files') +
      '</h3><p>' +
      tr(
        'Choose a person and open Records → Attach files. Add documents, images or an entire ZIP. Download them individually using the arrow beside each file. The app keeps attached ZIPs intact.',
      ) +
      '</p>' +
      '<h3>' +
      tr('Exchange genealogy files') +
      '</h3><p>' +
      tr(
        'File → Export this tree downloads the current tree in GEDCOM format with photo references. Import GEDCOM adds another tree from a UTF-8 file. Switch trees or create one using the name at the top left.',
      ) +
      '</p>' +
      '<h3>' +
      tr('Privacy') +
      '</h3><p>' +
      tr(
        'This file works offline. Everyone who has a copy can read the stored records, contact details, photos and attachments. Use File → Archive password for protected exports. Studio saves single-tree files separately.',
      ) +
      '</p></div>',
  );
}
