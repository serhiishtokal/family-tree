import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatFuzzyDate, parseFuzzyDate } from '../model/dates';
import type { FuzzyDate } from '../model/types';
import { useDateLocale } from './format';

// Поле даты: человек пишет как привык («12 марта 1950», «ок. 1950»),
// при выходе из поля дата разбирается и показывается в едином виде.
export function DateField({
  id,
  label,
  value,
  onCommit,
}: {
  id: string;
  label: string;
  value: FuzzyDate | undefined;
  onCommit: (date: FuzzyDate | undefined) => void;
}) {
  const { t } = useTranslation();
  const locale = useDateLocale();
  const formatted = formatFuzzyDate(value, locale);
  const [draft, setDraft] = useState<string>();
  const text = draft ?? formatted;

  const commit = () => {
    if (draft === undefined) return;
    const parsed = parseFuzzyDate(text);
    if (JSON.stringify(parsed) !== JSON.stringify(value)) onCommit(parsed);
    setDraft(undefined);
  };

  // A date is a local draft until blur or Enter. A tab refresh can precede both.
  const pending = draft !== undefined && draft !== formatted;
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  const notParsed = !!value?.text && !value.date;

  return (
    <label className="field">
      <span>{label}</span>
      <input
        id={id}
        value={text}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
        title={t('person.dateHint')}
        placeholder={locale === 'uk' ? 'дд.мм.рррр' : locale === 'ru' ? 'дд.мм.гггг' : locale === 'uz' ? 'kk.oo.yyyy' : 'd Mon yyyy'}
        aria-invalid={notParsed}
      />
      {notParsed && <small className="warn-text">{t('person.dateNotParsed')}</small>}
    </label>
  );
}
