import { tr, translateError } from '../core/language';
type Inputs =
  | 'search'
  | 'archiveFile'
  | 'gedFile'
  | 'attachmentInput'
  | 'upload'
  | 'died'
  | 'f_name'
  | 'f_given';
interface Elements extends Record<Inputs, HTMLInputElement> {
  dialog: HTMLDialogElement;
  form: HTMLFormElement;
  f_kind: HTMLSelectElement | HTMLInputElement;
  f_family: HTMLSelectElement;
  f_sex: HTMLSelectElement;
  f_which: HTMLSelectElement;
}
export function $<K extends string>(id: K): K extends keyof Elements ? Elements[K] : HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw Error(tr('Missing element ') + id);
  return element as K extends keyof Elements ? Elements[K] : HTMLElement;
}
export function messageOf(error: unknown) {
  return error instanceof Error
    ? translateError(error.message)
    : tr('Something went wrong. Your files on disk are unchanged.');
}
const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => entities[c]);
