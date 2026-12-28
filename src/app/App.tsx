import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from './state/store';
import { NoticeToast } from './ui/NoticeToast';
import { StartScreen } from './ui/StartScreen';
import { TopBar } from './ui/TopBar';
import { Workspace } from './ui/Workspace';

// Корень приложения: стартовый экран или открытое древо.
export function App({ embedded }: { embedded?: string }) {
  const { t } = useTranslation();
  const [initial, setInitial] = useState(embedded);
  const hasSession = useApp((s) => s.session !== null);

  return (
    <div className="app">
      {hasSession ? (
        <Workspace />
      ) : (
        <>
          <TopBar />
          <StartScreen embedded={initial} onConsume={() => setInitial(undefined)} />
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
