import type { Attachment } from '../core/library';
import type { GedNode } from '../core/gedcom';
import { state, rec } from '../core/session';
import { sectionHead, btn, notice, modal, freshKey, count } from './controls';
import { esc, $ } from './dom';
import { profileImage } from '../media/photos';
import { label } from '../core/gedcom';
import { transact } from './transactions';
import { download } from './files';
export function sizeLabel(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}
export function attachmentPanel(p: GedNode) {
  const files = state.tree.attachments.filter((a) => a.person === p.id);
  return (
    sectionHead('Files', btn('attach', 'Attach files', 'plus', 'subtle')) +
    (files.length
      ? files
          .map(
            (a) =>
              '<div class="attached"><span><b>' +
              esc(a.name) +
              '</b><small>' +
              sizeLabel(a.bytes.length) +
              '</small></span>' +
              btn('getAttachment', '', 'save', '', a.key, 'Download ' + a.name) +
              btn('removeAttachment', '', 'x', 'dangerText', a.key, 'Remove ' + a.name) +
              '</div>',
          )
          .join('')
      : notice('Attach documents, photo albums or ZIP files to this person.'))
  );
}
export function addAttachments() {
  const person = state.selected;
  modal(
    'Attach files',
    '<div class="relatedTo">' +
      profileImage(rec(person)) +
      '<b>' +
      esc(label(rec(person))) +
      '</b></div>' +
      '<label>Select one or more files<input id="attachmentInput" type="file" multiple required></label>' +
      notice(
        'Each file is kept intact. ZIP files stay closed. Save a new .familytree file or standalone HTML copy to keep these attachments.',
      ),
    'Attach files',
    async () => {
      const control = $('attachmentInput');
      const files = Array.from(control.files ?? []);
      if (!files.length) throw Error('Choose at least one file.');
      const incoming: Attachment[] = [];
      for (const file of files)
        incoming.push({
          key: freshKey(),
          person,
          name: file.name,
          bytes: new Uint8Array(await file.arrayBuffer()),
        });
      if (!$('dialog').open || !control.isConnected) return;
      transact(
        () => {
          state.tree.attachments = [...state.tree.attachments, ...incoming];
          state.pane = 'Records';
        },
        count(files.length, 'file', 'files') + ' attached',
        false,
      );
    },
  );
}
export function personFile(key: string) {
  return state.tree.attachments.find((a) => a.key === key && a.person === state.selected);
}
export function getAttachment(key: string) {
  const item = personFile(key);
  if (item)
    download(
      new Blob([item.bytes], { type: 'application/octet-stream' }),
      item.name.replace(/[\\/\x00-\x1f]/g, '-'),
    );
}
export function removeAttachment(key: string) {
  const item = personFile(key);
  if (!item) return;
  modal(
    'Remove attachment',
    notice('Remove “' + item.name + '” from this person? Previously saved copies stay unchanged.'),
    'Remove',
    () => {
      transact(
        () => {
          state.tree.attachments = state.tree.attachments.filter((a) => a.key !== key);
        },
        'Attachment removed',
        false,
      );
    },
  );
}
