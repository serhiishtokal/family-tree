import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newArchive } from '../model/archive';
import { serializeArchive } from '../file/format';
import { download, fileNameFor } from '../file/io';
import { exportGedcom } from '../gedcom/export';
import { branchIds, extractBranch, type BranchMode } from '../model/merge';
import { isLiving } from '../model/queries';
import type { PersonId } from '../model/types';
import { getState, notify, useApp } from '../state/store';
import { useNameOf } from './format';
import { Modal } from './Modal';

// «Сохранить ветку»: потомки или предки одного человека — отдельным файлом.
// Удобно, чтобы поделиться с роднёй только их частью рода.

type Format = 'archive' | 'gedcom';

export function BranchDialog({ personId, onClose }: { personId: PersonId; onClose: () => void }) {
  const { t } = useTranslation();
  const tree = useApp((s) => s.session!.history.present.active);
  const encrypted = useApp((s) => !!s.session?.key);
  const nameOf = useNameOf();
  const person = tree.people[personId];
  const [mode, setMode] = useState<BranchMode>('descendants');
  const [withSpouses, setWithSpouses] = useState(true);
  const [format, setFormat] = useState<Format>('archive');
  const [hideLiving, setHideLiving] = useState(true);

  const name = person ? t('branch.fileName', { name: nameOf(person), tree: tree.name }) : tree.name;
  const ids=useMemo(()=>person?branchIds(tree,personId,mode,withSpouses):new Set<string>(),[tree,person,personId,mode,withSpouses]);
  const count=ids.size;
  const living=[...ids].filter(id=>isLiving(tree.people[id])).length;

  const run = async () => {
    const s = getState().session;
    if (!s || !person) return;
    const branch=extractBranch(tree,personId,mode,withSpouses,name);
    let file: string;
    if (format === 'archive') {
      file = fileNameFor(name);
      download(await serializeArchive(newArchive(branch), null, s.media), file);
    } else {
      const out = exportGedcom(branch, s.media, { version: '5.5.1', hideLiving, includePhotos: false, appVersion: __APP_VERSION__ });
      file = fileNameFor(out.fileStem).replace(/\.familytree$/, `.${out.extension}`);
      download(out.bytes, file);
    }
    notify('gedcom.exported', { name: file });
    onClose();
  };

  if (!person) return null;
  return (
    <Modal
      title={t('branch.title')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary" onClick={run} disabled={count === 0} data-autofocus>
            {t('branch.save', { count })}
          </button>
        </>
      }
    >
      <p className="muted small">{t('branch.hint', { name: nameOf(person) })}</p>
      <fieldset className="radio-group">
        <legend>{t('branch.what')}</legend>
        <label className="checkbox">
          <input type="radio" name="branch-mode" checked={mode === 'descendants'} onChange={() => setMode('descendants')} />
          <span>{t('branch.descendants')}</span>
        </label>
        <label className="checkbox">
          <input type="radio" name="branch-mode" checked={mode === 'ancestors'} onChange={() => setMode('ancestors')} />
          <span>{t('branch.ancestors')}</span>
        </label>
      </fieldset>
      <label className="checkbox">
        <input type="checkbox" checked={withSpouses} onChange={(e) => setWithSpouses(e.target.checked)} />
        <span>{t('branch.withSpouses')}</span>
      </label>
      <fieldset className="radio-group">
        <legend>{t('branch.format')}</legend>
        <label className="checkbox">
          <input type="radio" name="branch-format" checked={format === 'archive'} onChange={() => setFormat('archive')} />
          <span>
            <strong>.familytree</strong> — {t('branch.archiveHint')}
          </span>
        </label>
        <label className="checkbox">
          <input type="radio" name="branch-format" checked={format === 'gedcom'} onChange={() => setFormat('gedcom')} />
          <span>
            <strong>GEDCOM</strong> — {t('branch.gedcomHint')}
          </span>
        </label>
      </fieldset>
      {format === 'gedcom' && (
        <label className="checkbox">
          <input type="checkbox" checked={hideLiving} onChange={(e) => setHideLiving(e.target.checked)} />
          <span>{t('gedcom.hideLiving', { count: living })}</span>
        </label>
      )}
      {format === 'archive' && encrypted && <p className="muted small">{t('branch.noPassword')}</p>}
    </Modal>
  );
}
