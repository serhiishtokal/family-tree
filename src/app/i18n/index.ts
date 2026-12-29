import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ru } from './ru';
import { uk } from './uk';
import { en } from './en';
import { uz } from './uz';
import { DEFAULT_LANGUAGE, LANGUAGES, preferredLanguage, type LanguageCode } from './languages';
import { readSetting, writeSetting } from '../lib/storage';

export { LANGUAGES, type LanguageCode };

export function setLanguage(code: LanguageCode): void {
  writeSetting('language', code);
  void i18n.changeLanguage(code);
}

const initial = preferredLanguage(readSetting('language'));
document.documentElement.lang = initial;

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, uk: { translation: uk }, ru: { translation: ru }, uz: { translation: uz } },
  supportedLngs: LANGUAGES.map(({ code }) => code),
  lng: initial,
  fallbackLng: DEFAULT_LANGUAGE,
  // React сам экранирует текст, двойное экранирование не нужно
  interpolation: { escapeValue: false },
});

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;
});

export default i18n;
