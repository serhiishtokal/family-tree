import i18n from '../i18n';
import { isLanguage } from '../i18n/languages';
import { createExample } from '../model/example';
import { openSession, select } from '../state/store';
import { setView } from '../state/view';
import { parseDeepLink, type DeepLink } from './deeplinkParse';
import { setThemeFromLink } from './theme';

// Ссылки вида FamilyTree.html#demo&chart=fan&lang=en — открыть пример сразу.
// Нужны для README («посмотреть пример») и для снимков экрана.
// В ссылке только настройки вида — никаких данных древа.

/** Применить настройки из адреса (до первой отрисовки) */
export function applyDeepLinkSettings(): DeepLink {
  const link = parseDeepLink(window.location.hash);
  // A link may request a language for this visit. Only the language controls save a preference.
  if (isLanguage(link.lang)) void i18n.changeLanguage(link.lang);
  if (link.theme) setThemeFromLink(link.theme);
  if (link.chart || link.mode) setView({ ...(link.chart && { chart: link.chart }), ...(link.mode && { mode: link.mode }) });
  return link;
}

/** Открыть пример, если в адресе #demo. Адрес очищается, чтобы перезагрузка не создавала копию */
export async function openDeepLinkDemo(link: DeepLink): Promise<void> {
  if (!link.demo) return;
  const tree = createExample(i18n.resolvedLanguage);
  const opening = openSession({ tree, key: null, example: true, syncedWithFile: false });
  if (link.card && tree.rootPersonId) select(tree.rootPersonId);
  await opening;
}
