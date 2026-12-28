type Inputs = 'search' | 'archiveFile' | 'gedFile' | 'attachmentInput' | 'upload' | 'died' | 'f_name';
interface Elements extends Record<Inputs, HTMLInputElement> {
  dialog: HTMLDialogElement;
  form: HTMLFormElement;
  f_kind: HTMLSelectElement;
  f_which: HTMLSelectElement;
}
export function $<K extends string>(id: K): K extends keyof Elements ? Elements[K] : HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw Error('Missing element ' + id);
  return element as K extends keyof Elements ? Elements[K] : HTMLElement;
}
export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Your files on disk are unchanged.';
}
const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => entities[c]);
