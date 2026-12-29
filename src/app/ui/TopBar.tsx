import { TreeMark } from './TreeMark';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { go, home, usePages } from '../state/pages';
import { pageTitle } from '../state/navigation';
import { useApp } from '../state/store';
import { useNameOf } from './format';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SettingsMenu } from './SettingsMenu';

export function TopBar({ children, compact }: { children?: ReactNode; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <header className={compact ? 'header header-compact' : 'header'}>
      <button type="button" className="brand" onClick={home} aria-label={t('nav.home') + ' · Family Tree'}>
        <TreeMark />
        <span>
          <span className="brand-name">Family Tree</span>
          {!compact && <span className="brand-tagline">{t('app.tagline')}</span>}
        </span>
      </button>
      {children}
      {!compact && (
        <div className="home-history">
          <HistoryButtons />
        </div>
      )}
      <SettingsMenu />
    </header>
  );
}

export function HistoryButtons() {
  const { t } = useTranslation();
  const nameOf = useNameOf();
  const tree = useApp((s) => s.session?.history.present.active);
  const pages = usePages();
  if (!pages.back && !pages.forward && !tree) return null;
  return (['back', 'forward'] as const).map((direction) => {
    const step = pages[direction];
    const stop = step?.entry.stop;
    const person = stop?.selectedId ?? (stop?.view.mode === 'tree' ? stop.focusId : undefined);
    const destination = step?.entry.page;
    const name =
      person && tree?.people[person] ? nameOf(tree.people[person]) : destination && t(pageTitle(destination));
    const label = t(direction === 'back' ? 'tree.goBack' : 'tree.goForward');
    const Icon = direction === 'back' ? ArrowLeft : ArrowRight;
    return (
      <button
        key={direction}
        type="button"
        className="icon-btn"
        disabled={!step}
        aria-label={label}
        title={name ? label + ' · ' + name : label}
        onClick={() => step && go(step.delta)}
      >
        <Icon size={18} />
      </button>
    );
  });
}
