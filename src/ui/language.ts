import { archiveLanguage, setArchiveLanguage, tr } from '../core/language';
import i18n, { setLanguage } from '../studio/i18n';
import { $ } from './dom';

export function languagePicker(compact = false) {
  return (
    '<select aria-label="' +
    tr('Language') +
    '" class="language" title="English / Українська">' +
    ['en', 'uk']
      .map(
        (code) =>
          '<option value="' +
          code +
          '"' +
          (code === archiveLanguage ? ' selected' : '') +
          '>' +
          (compact ? code.toUpperCase() : code === 'uk' ? 'Українська' : 'English') +
          '</option>',
      )
      .join('') +
    '</select>'
  );
}

// Capture only the fixed app shell before opening a file. Never scan user records.
const welcome = Array.from(
  document.querySelectorAll<HTMLElement>(
    '#welcome h1, #welcome p, #welcome button:not(.studioEntry), .studioEntry > *, #welcome small:not(#version)',
  ),
  (el) => ({ el, key: el.textContent! }),
);
const labels = ['brand', 'nav', 'search', 'canvas'].map((id) => ({
  el: $(id),
  key: $(id).getAttribute('aria-label')!,
}));

export function localizeShell() {
  setArchiveLanguage(i18n.language === 'uk' ? 'uk' : 'en');
  document.documentElement.lang = archiveLanguage;
  document.title = tr('Family archive');
  for (const { el, key } of welcome) el.textContent = tr(key);
  for (const { el, key } of labels) el.setAttribute('aria-label', tr(key));
  $('search').placeholder = tr('Find a person');
  $('welcomeLanguage').innerHTML = languagePicker();
  $('version').textContent = 'v' + __APP_VERSION__;
}

export function startLanguage(redraw: () => void) {
  localizeShell();
  i18n.on('languageChanged', (code) => {
    setArchiveLanguage(code === 'uk' ? 'uk' : 'en');
    if (document.body.classList.contains('in-studio')) {
      document.title = tr('Family Tree Studio');
    }
  });
  document.addEventListener('change', (e) => {
    if (!(e.target instanceof HTMLSelectElement) || !e.target.classList.contains('language')) return;
    setLanguage(e.target.value === 'uk' ? 'uk' : 'en');
    localizeShell();
    $('toast').hidden = true;
    if (!$('app').hidden) redraw();
  });
}
