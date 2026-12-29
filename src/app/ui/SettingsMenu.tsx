import { ArrowLeft, Check, Home, Keyboard, Monitor, Settings } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, setLanguage } from '../i18n';
import { THEMES, THEME_SWATCH, useTheme } from '../lib/theme';
import { closeHelp, openHelp, useUi } from '../state/ui';
import { go, home, settings, usePages } from '../state/pages';
import { HelpDialog } from './HelpDialog';

export function SettingsMenu() {
  const { t } = useTranslation();
  const helpOpen = useUi((s) => s.helpOpen);
  useTheme();
  return (
    <div className="settings">
      <button
        type="button"
        className="icon-btn"
        title={t('settings.title')}
        aria-label={t('settings.title')}
        onClick={settings}
      >
        <Settings size={20} strokeWidth={1.75} />
      </button>
      {helpOpen && <HelpDialog onClose={closeHelp} />}
    </div>
  );
}

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useTheme();
  const helpOpen = useUi((s) => s.helpOpen);
  const { back } = usePages();
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        if (back) go(back.delta);
        else home();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [back]);
  return (
    <main className="main settings-page">
      <section className="welcome">
        <nav className="settings-nav">
          {back && (
            <button className="home-link" type="button" onClick={() => go(back.delta)}>
              <ArrowLeft size={17} />
              {t('tree.goBack')}
            </button>
          )}
          <button className="home-link" type="button" onClick={home}>
            <Home size={17} />
            {t('nav.home')}
          </button>
        </nav>
        <h1>{t('settings.title')}</h1>
        <div className="settings-options">
          <div className="popover-section">
            <div className="popover-label">{t('header.language')}</div>
            <div className="segmented segmented-full">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  aria-pressed={i18n.resolvedLanguage === l.code}
                  className={i18n.resolvedLanguage === l.code ? 'active' : ''}
                  onClick={() => setLanguage(l.code)}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          <div className="popover-section">
            <div className="popover-label">{t('header.theme')}</div>
            <div className="theme-grid">
              {THEMES.map((th) => (
                <button
                  key={th}
                  type="button"
                  className={theme === th ? 'theme-option active' : 'theme-option'}
                  onClick={() => setTheme(th)}
                  aria-pressed={theme === th}
                >
                  <span className="swatch" aria-hidden="true">
                    {th === 'system' ? (
                      <Monitor size={18} strokeWidth={1.75} />
                    ) : (
                      <>
                        <span style={{ background: THEME_SWATCH[th][0] }} />
                        <span style={{ background: THEME_SWATCH[th][1] }} />
                        <span style={{ background: THEME_SWATCH[th][2] }} />
                      </>
                    )}
                    {theme === th && <Check className="swatch-check" size={14} strokeWidth={3} />}
                  </span>
                  <span className="small">{t(`themes.${th}`)}</span>
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="menu-item" onClick={openHelp}>
            <Keyboard size={16} strokeWidth={1.75} /> {t('help.title')}
          </button>
        </div>
      </section>
      {helpOpen && <HelpDialog onClose={closeHelp} />}
    </main>
  );
}
