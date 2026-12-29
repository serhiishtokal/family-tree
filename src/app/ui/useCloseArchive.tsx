import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { closeSession, flush, getState, hasUnsavedFileChanges, saveNow, type Session } from '../state/store';
import { ConfirmDialog } from './Modal';

export function useCloseArchive(session: Session) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<'close' | 'discard' | null>(null);
  const close = async () => {
    const pending = getState().session;
    if (!pending || pending.savingToFile || pending.token !== session.token) return;
    if (dialog !== 'discard') {
      const saved = await flush();
      const active = getState().session;
      if (!active || active.token !== pending.token || active.savingToFile) return;
      if (active.revision !== pending.revision) {
        setDialog('close');
        return;
      }
      if (!saved && hasUnsavedFileChanges(active)) {
        setDialog('discard');
        return;
      }
    }
    closeSession();
  };
  return {
    requestClose: () => (hasUnsavedFileChanges() ? setDialog('close') : void close()),
    confirmation: (dialog === 'close' || dialog === 'discard') && (
      <ConfirmDialog
        key={dialog}
        title={t('close.title')}
        text={t(dialog === 'discard' ? 'close.failed' : session.localCopies ? 'close.unsaved' : 'library.temporary')}
        confirmLabel={t(dialog === 'discard' || !session.localCopies ? 'close.discard' : 'close.confirm')}
        danger={dialog === 'discard' || !session.localCopies}
        onClose={() => setDialog(null)}
        onConfirm={() => void close()}
        extra={
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await saveNow();
              if (!hasUnsavedFileChanges()) void close();
            }}
          >
            {t('close.saveFirst')}
          </button>
        }
      />
    ),
  };
}
