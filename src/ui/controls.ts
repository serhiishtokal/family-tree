import { tr } from '../core/language';
import { esc, $, messageOf } from './dom';
export const icons: Record<string, string> = {
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  tree: 'M12 9v5M5 16v-3h14v3M9 3h6v6H9zM2 16h6v5H2zM16 16h6v5h-6z',
  people:
    'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M14 4a4 4 0 0 1 0 7.5M18 14a5 5 0 0 1 4 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  book: 'M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M6 18 18 6',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5',
  undo: 'M9 4 3 10l6 6M3 10h10c5 0 7 3 7 8v1',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
  center: 'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M12 12h.1',
  edit: 'm4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  dots: 'M4 12h.2M12 12h.2M20 12h.2',
  check: 'm4 12 5 5L20 6',
  image: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M17 8h.1',
  delete: 'M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2.2Q12 12 12 14M12 17h.1',
  file: 'M6 3h8l5 5v13H6zM14 3v6h5M9 13h7m-7 4h5',
  link: 'M9 15l6-6M11 6l1-1a5 5 0 1 1 7 7l-2 2M7 10l-2 2a5 5 0 0 0 7 7l2-2',
  leaf: 'M12 21V10m0 7C5 17 2 13 2 8q9 0 10 9m0 0q1-9 10-9c0 5-3 9-10 9M12 11Q6 7 12 2q6 5 0 9',
};
export const ico = (k: string, n = 18) =>
  '<svg aria-hidden="true" width="' +
  n +
  '" height="' +
  n +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
  (k === 'dots' ? 3.5 : 1.75) +
  '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[k] +
  '"/></svg>';
export function btn(act: string, text = '', icon = '', cls = '', id = '', title = '') {
  return (
    '<button type="button" class="' +
    cls +
    '" data-act="' +
    act +
    '" data-id="' +
    esc(id) +
    '"' +
    (title ? ' title="' + esc(title) + '" aria-label="' + esc(title) + '"' : '') +
    '>' +
    (icon ? ico(icon) : '') +
    (text ? '<span>' + esc(text) + '</span>' : '') +
    '</button>'
  );
}
export { count } from '../core/language';
export const sectionHead = (s: string, r = '') =>
  '<div class="sectionHead"><h3>' + esc(s) + '</h3>' + r + '</div>';
export const notice = (s: string) => '<p class="muted note">' + esc(s) + '</p>';
let toastTimer: ReturnType<typeof setTimeout>;
export function notify(s: string) {
  $('toast').textContent = s;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3500);
}
export function dismiss() {
  $('menu').hidden = true;
  $('results').hidden = true;
}
export function pop(anchor: HTMLElement, html: string) {
  const m = $('menu');
  m.innerHTML = html;
  m.hidden = false;
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 7)) + 'px';
}
export function modal(
  title: string,
  body: string,
  ok?: string,
  action?: (fields: Record<string, string>) => void | Promise<void>,
  cls = '',
) {
  dismiss();
  const d = $('dialog');
  d.className = cls;
  d.innerHTML =
    '<form id="form"><div class="modalHead"><h2>' +
    esc(title) +
    '</h2>' +
    btn('cancel', '', 'x', '', '', tr('Close dialog')) +
    '</div><div class="modalBody">' +
    body +
    '<div id="error" role="alert" hidden></div></div>' +
    (ok
      ? '<div class="modalFoot">' +
        btn('cancel', tr('Cancel')) +
        '<button type="submit" class="primary">' +
        esc(ok) +
        '</button></div>'
      : '') +
    '</form>';
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    if (!action) return;
    try {
      await action(Object.fromEntries([...new FormData($('form'))].map(([key, v]) => [key, String(v)])));
    } catch (err) {
      showError(messageOf(err));
    }
  };
  if (!d.open) d.showModal();
}
export function closeModal() {
  const d = $('dialog');
  d.close();
  d.innerHTML = '';
}
export function showError(s: string) {
  if (!document.getElementById('error')) {
    notify(s);
    return;
  }
  $('error').textContent = s;
  $('error').hidden = false;
  $('error').scrollIntoView({ block: 'nearest' });
}
export const field = (key: string, title: string, val = '', hint = '', extra = '') =>
  '<label>' +
  esc(title) +
  '<input autocomplete="off" name="' +
  key +
  '" id="f_' +
  key +
  '" value="' +
  esc(val) +
  '" placeholder="' +
  esc(hint) +
  '" ' +
  extra +
  '></label>';
export const memo = (key: string, title: string, value: string) =>
  '<label>' + esc(title) + '<textarea name="' + key + '" rows="3">' + esc(value) + '</textarea></label>';
export const optionsFor = (opts: string[][], value: string) =>
  opts
    .map(
      ([k, t]) =>
        '<option value="' + esc(k) + '" ' + (k === value ? 'selected' : '') + '>' + esc(t) + '</option>',
    )
    .join('');
export const choose = (key: string, title: string, opts: string[][], value: string) =>
  '<label>' +
  esc(title) +
  '<select id="f_' +
  key +
  '" name="' +
  key +
  '">' +
  optionsFor(opts, value) +
  '</select></label>';
export const grid = (s: string) => '<div class="grid">' + s + '</div>';
export const freshKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
