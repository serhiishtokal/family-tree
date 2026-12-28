import {ArchiveReturn} from '../../integration/ArchiveReturn';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsMenu } from './SettingsMenu';

export function TopBar({ children, compact }: { children?: ReactNode; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <header className={compact ? 'header header-compact' : 'header'}>
      <div className="brand">
        <ArchiveReturn />
        <div>
          <div className="brand-name">Studio</div>
          {!compact && <div className="brand-tagline">{t('app.tagline')}</div>}
        </div>
      </div>
      {children}
      <SettingsMenu />
    </header>
  );
}
