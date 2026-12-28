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
    'Applies to future .familytree and standalone HTML exports. Keep your password safe. It cannot be recovered. Previous files and GEDCOM exports are unchanged.',
  );
  modal(
    archiveKey ? 'Change archive password' : 'Protect archive',
    warning +
      input('password', 'New password') +
      input('again', 'Repeat password') +
      (archiveKey ? btn('clearKey', 'Remove password from future exports', '', 'dangerText') : ''),
    'Set password',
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
        'Remove password?',
        notice('New archive and standalone exports will be readable by anyone who gets a copy.'),
        'Remove password',
        () => setKey(null),
      );
}
function setKey(key: EncryptionKey | null) {
  useKey(key);
  state.dirty = true;
  closeModal();
  header();
  notify('Export a new archive to save the change.');
}
export function unlock(
  input: ArrayBuffer,
  open: (bytes: ArrayBuffer, key: EncryptionKey | null) => Promise<void>,
) {
  const bytes = new Uint8Array(input);
  if (!isEncrypted(bytes)) return open(input, null);
  modal(
    'Unlock family archive',
    '<label>Password<input type="password" name="password" autocomplete="current-password" required></label>',
    'Unlock',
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
