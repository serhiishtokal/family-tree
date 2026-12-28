import { TreeMark } from './TreeMark';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsMenu } from './SettingsMenu';

export function TopBar({ children, compact }: { children?: ReactNode; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <header className={compact ? 'header header-compact' : 'header'}>
      <div className="brand">
        <TreeMark />
        <div>
          <div className="brand-name">Family Tree</div>
          {!compact && <div className="brand-tagline">{t('app.tagline')}</div>}
        </div>
      </div>
      {children}
      <SettingsMenu />
    </header>
  );
}
