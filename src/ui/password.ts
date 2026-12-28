import { tr } from '../core/language';
import { deriveKey, decrypt, encrypt, isEncrypted, type EncryptionKey } from '../studio/file/crypto';
import { modal, notice, btn, closeModal, notify } from './controls';
import { state } from '../core/session';
import { header } from './view';
import { $ } from './dom';
import type { Bytes } from '../core/library';

export let archiveKey: EncryptionKey | null = null;
export function useKey(key: EncryptionKey | null) {
  archiveKey = key;
}
export async function seal(bytes: Bytes) {
  return archiveKey ? ((await encrypt(bytes, archiveKey)) as Bytes) : bytes;
}
export function protectArchive() {
  const input = (key: string, label: string) =>
    '<label>' + label + '<input autocomplete="new-password" type="password" name="' + key + '"></label>';
  const warning = notice(
    tr(
      'Applies to future .familytree and standalone HTML exports. Keep your password safe. It cannot be recovered. Previous files and GEDCOM exports are unchanged.',
    ),
  );
  modal(
    archiveKey ? tr('Change archive password') : tr('Protect archive'),
    warning +
      input('password', tr('New password')) +
      input('again', tr('Repeat password')) +
      (archiveKey ? btn('clearKey', tr('Remove password from future exports'), '', 'dangerText') : ''),
    tr('Set password'),
    async (f) => {
      if (f.password.length < 8) throw Error('Use at least eight characters.');
      if (f.password !== f.again) throw Error('The passwords do not match.');
      const form = $('form');
      const next = await deriveKey(f.password);
      if (form.isConnected && $('dialog').open) setKey(next);
    },
  );
  const clear = $('dialog').querySelector<HTMLButtonElement>('[data-act="clearKey"]');
  if (clear)
    clear.onclick = () =>
      modal(
        tr('Remove password?'),
        notice(tr('New archive and standalone exports will be readable by anyone who gets a copy.')),
        tr('Remove password'),
        () => setKey(null),
      );
}
function setKey(key: EncryptionKey | null) {
  useKey(key);
  state.dirty = true;
  closeModal();
  header();
  notify(tr('Export a new archive to save the change.'));
}
export function unlock(
  input: ArrayBuffer,
  open: (bytes: ArrayBuffer, key: EncryptionKey | null) => Promise<void>,
) {
  const bytes = new Uint8Array(input);
  if (!isEncrypted(bytes)) return open(input, null);
  modal(
    tr('Unlock family archive'),
    '<label>' +
      tr('Password') +
      '<input type="password" name="password" autocomplete="current-password" required></label>',
    tr('Unlock'),
    async (f) => {
      const form = $('form');
      let result;
      try {
        result = await decrypt(bytes, f.password);
      } catch {
        throw Error('Check the password and try again, or choose an intact backup.');
      }
      if (form.isConnected && $('dialog').open) await open(new Uint8Array(result.plain).buffer, result.key);
    },
  );
}
