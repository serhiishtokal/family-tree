import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { useApp } from '../studio/state/store';
import { leave, linkedSession } from './studio';
import { messageOf } from '../ui/dom';
import { archiveKey } from '../ui/password';

export function ArchiveReturn() {
  const { t } = useTranslation();
  const session = useApp((s) => s.session);
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const linked = linkedSession();
  async function finish(apply: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await leave(apply);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
      if (!dialog.current?.open) dialog.current?.showModal();
    }
  }
  return (
    <>
      <button
        className="archiveReturn"
        aria-label={t('archive.back')}
        title={t('archive.back')}
        onClick={() => {
          if (!session || (linked && !session.revision)) void finish(false);
          else dialog.current?.showModal();
        }}
      >
        <ArrowLeft size={17} />
        <span>{t('archive.back')}</span>
      </button>
      <dialog
        className="studio-transfer"
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>{t('archive.back')}</h2>
        <p>{t(linked ? 'archive.linked' : 'archive.copy')}</p>
        {session?.key && <p>{t(archiveKey ? 'archive.existingKey' : 'archive.newKey')}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="transfer-actions">
          <button className="btn" disabled={busy} onClick={() => dialog.current?.close()}>
            {t('archive.cancel')}
          </button>
          <button className="btn" disabled={busy} onClick={() => void finish(false)}>
            {t('archive.discard')}
          </button>
          <button className="btn btn-primary" disabled={busy} onClick={() => void finish(true)}>
            {t('archive.apply')}
          </button>
        </div>
      </dialog>
    </>
  );
}
