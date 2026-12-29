import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBlocker } from 'react-router';
import { hasUnsavedFileChanges, useApp } from './state/store';
import { pageTitle } from './state/navigation';
import { usePages } from './state/pages';
import { NoticeToast } from './ui/NoticeToast';
import { StartScreen } from './ui/StartScreen';
import { TopBar } from './ui/TopBar';
import { Workspace } from './ui/Workspace';
import { SettingsPage } from './ui/SettingsMenu';

export function App({ embedded }: { embedded?: string }) {
  const { t } = useTranslation();
  const [initial, setInitial] = useState(embedded);
  const hasSession = useApp((s) => s.session !== null);
  const { current, restoreKey } = usePages();
  const { page } = current;
  const isWorkspace = page !== 'home' && page !== 'settings';
  const label = pageTitle(page);

  // Returning Home retains the live session, including its unload protection.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (hasUnsavedFileChanges()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  useEffect(() => {
    document.title = t(label) + ' · Family Tree';
  }, [label, t]);

  // A system Back gesture must not silently throw away an unfinished modal form.
  const blocker = useBlocker(
    ({ historyAction }) => historyAction === 'POP' && !!document.querySelector('dialog[open]'),
  );
  useEffect(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);

  return (
    <div className="app">
      {page === 'settings' ? (
        <SettingsPage />
      ) : hasSession && isWorkspace ? (
        <Workspace key={restoreKey} />
      ) : (
        <>
          <TopBar />
          <StartScreen
            embedded={initial}
            onConsume={() => setInitial(undefined)}
            pending={isWorkspace ? t(label) : undefined}
          />
          <footer className="footer">
            <span>{t('footer.version', { version: __APP_VERSION__ })}</span>
            <span>.familytree</span>
          </footer>
        </>
      )}
      <NoticeToast />
    </div>
  );
}
