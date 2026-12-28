import { Lock } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { decrypt, decryptWithKey } from '../file/crypto';
import { deserializeArchive } from '../file/format';
import { addMedia, applyArchive, getState, notify, useApp } from '../state/store';
import { MAX_SNAPSHOTS, listSnapshots, type Snapshot } from '../storage/local';
import { formatDateTime } from './format';
import { Modal } from './Modal';

// Автокопии из браузера. Восстановление — обычное изменение древа, его можно отменить (Ctrl+Z).
// Копия могла быть сделана с другим паролем (или когда пароль был, а теперь снят) —
// тогда спрашиваем пароль прямо здесь.
export function SnapshotsDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const treeId = useApp((s) => s.session!.history.present.id);
  const [items, setItems] = useState<Snapshot[] | null>(null);
  const [locked, setLocked] = useState<Snapshot | null>(null);
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const canceled = useRef(false);
  const cancel = () => {
    canceled.current = true;
    onClose();
  };

  useEffect(() => {
    canceled.current = false;
    void listSnapshots(treeId).then(setItems, () => setFailed(true));
    return () => {
      canceled.current = true;
    };
  }, [treeId]);

  const restore = async (snap: Snapshot, pass?: string) => {
    const session = getState().session;
    if (!session || busy) return;
    const valid = () => !canceled.current && getState().session?.token === session.token && getState().session?.revision === session.revision;
    setBusy(true);
    setFailed(false);
    setWrong(false);
    try {
      let bytes = snap.bytes;
      if (snap.encrypted) {
        try {
          if (pass) bytes = (await decrypt(bytes, pass)).plain;
          else if (session.key) bytes = await decryptWithKey(bytes, session.key);
          else {
            setLocked(snap);
            setPassword('');
            return;
          }
        } catch {
          setLocked(snap);
          setWrong(!!pass);
          if (!pass) setPassword('');
          return;
        }
      }
      const { archive, media } = await deserializeArchive(bytes);
      if (!valid() || archive.id !== treeId) {
        setFailed(true);
        return;
      }
      addMedia(media);
      applyArchive(archive);
      notify('snapshots.restored', { date: formatDateTime(snap.at, i18n.language) });
      onClose();
    } catch {
      if (valid()) setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const unlock = (e: FormEvent) => {
    e.preventDefault();
    if (locked && password) void restore(locked, password);
  };

  return (
    <Modal title={t('snapshots.title')} onClose={cancel}>
      {failed && (
        <p role="alert" className="error-text">
          {t('errors.load.corrupt')}
        </p>
      )}
      <p className="muted small">{t('snapshots.text', { max: MAX_SNAPSHOTS })}</p>
      {items && items.length === 0 && <p>{t('snapshots.empty')}</p>}
      <ul className="rel-list">
        {items?.map((s) => (
          <li key={s.id} className="rel-row">
            <span className="grow">
              {s.encrypted && <Lock size={13} className="inline-icon" />}
              {formatDateTime(s.at, i18n.language)} <span className="muted small">· {t('welcome.people', { count: s.peopleCount })}</span>
            </span>
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => void restore(s)}>
              {t('snapshots.restore')}
            </button>
          </li>
        ))}
      </ul>
      {locked && (
        <form className="form confirm-inline" onSubmit={unlock}>
          <p>{t('snapshots.otherPassword')}</p>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label={t('password.password')} autoFocus />
          {wrong && <p className="error-text">{t('unlock.wrong')}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={!password || busy}>
              {t('snapshots.restore')}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
