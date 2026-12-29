import { usePageState, usePageScroll } from '../state/pages';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpenText, Camera, Download, FileText, FolderOpen, Paperclip, Trash2 } from 'lucide-react';
import { child, writeNodes } from '../gedcom/lines';
import { download } from '../file/io';
import { randomId } from '../model/ids';
import { updatePerson } from '../model/ops';
import { citationsOf, sourcesOf } from '../model/sources';
import { parentFamiliesOf, unionsOf } from '../model/queries';
import type { Attachment, GedNode, Person } from '../model/types';
import { addMedia, apply, getState, notify, select, useApp } from '../state/store';
import { setView } from '../state/view';
import { useNameOf } from './format';
import { Avatar, urlFor } from './media';
import { ConfirmDialog } from './Modal';

function RawRecord({ record }: { record: GedNode }) {
  const { t } = useTranslation();
  return (
    <details className="raw">
      <summary>
        {t('library.raw')} · {record.xref ?? record.tag}
      </summary>
      <pre>{writeNodes([record], { allowConc: false }).join('\n')}</pre>
    </details>
  );
}

function saveAttachment(file: Attachment) {
  const bytes = getState().session?.media[file.id];
  if (bytes) download(bytes, file.name.replace(/[\\/\x00-\x1f]/g, '-'));
}

function FileRow({ file, remove }: { file: Attachment; remove?: () => void }) {
  const { t } = useTranslation();
  const bytes = useApp((s) => s.session!.media[file.id]);
  return (
    <div className="file-row">
      <FileText size={17} />
      <span>
        {file.name} <small className="muted">{Math.ceil(bytes.byteLength / 1024)} KB</small>
      </span>
      <button className="icon-btn" title={t('gedcom.download')} onClick={() => saveAttachment(file)}>
        <Download size={17} />
      </button>
      {remove && (
        <button className="icon-btn icon-btn-danger" title={t('common.remove')} onClick={remove}>
          <Trash2 size={16} />
        </button>
      )}
    </div>
  );
}

export function Records({ person }: { person: Person }) {
  const { t } = useTranslation();
  const tree = useApp((s) => s.session!.history.present.active);
  const input = useRef<HTMLInputElement>(null);
  const [remove, setRemove] = useState<Attachment>();
  const [busy, setBusy] = useState(false);
  const citations = citationsOf(person);
  const records = tree.gedcomRecords ?? [];
  const families = [...parentFamiliesOf(tree, person.id), ...unionsOf(tree, person.id)];
  const attach = async (files: File[]) => {
    if (!files.length) return;
    const token = getState().session?.token;
    setBusy(true);
    try {
      const additions = files.map((f) => ({ name: f.name, id: randomId('file') }));
      const payloads = await Promise.all(
        files.map(async (f, i) => [additions[i].id, new Uint8Array(await f.arrayBuffer())] as const),
      );
      const active = getState().session?.history.present.active;
      if (token !== getState().session?.token || active?.id !== tree.id || !active.people[person.id]) return;
      addMedia(Object.fromEntries(payloads));
      apply((tr) =>
        updatePerson(tr, person.id, (p) => ({ ...p, attachments: [...(p.attachments ?? []), ...additions] })),
      );
    } catch {
      notify('errors.load.unknown', undefined, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tab-panel records">
      <button className="btn btn-small" disabled={busy} onClick={() => input.current?.click()}>
        <Paperclip size={16} />
        {t('library.attach')}
      </button>
      <input
        hidden
        ref={input}
        type="file"
        multiple
        onChange={(e) => {
          void attach(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {(person.attachments ?? []).map((f) => (
        <FileRow key={f.id} file={f} remove={() => setRemove(f)} />
      ))}
      {remove && (
        <ConfirmDialog
          title={t('common.remove')}
          text={remove.name}
          confirmLabel={t('common.remove')}
          danger
          onClose={() => setRemove(undefined)}
          onConfirm={() => {
            apply((tr) =>
              updatePerson(tr, person.id, (p) => ({
                ...p,
                attachments: p.attachments?.filter((a) => a.id !== remove.id),
              })),
            );
            setRemove(undefined);
          }}
        />
      )}
      <h3>
        {t('library.citations')} · {citations.length}
      </h3>
      {citations.map((c, i) => {
        const source = records.find((r) => r.xref === c.sourceId);
        return (
          <details key={i}>
            <summary>
              {child(source, 'TITL')?.value ?? c.sourceId} · {c.tag}
            </summary>
            <p>{c.detail}</p>
            {source && <RawRecord record={source} />}
          </details>
        );
      })}
      {person.unresolvedParents && <p className="warn-text">{t('library.unresolved')}</p>}
      {person.gedcom?.record && <RawRecord record={person.gedcom.record} />}
      {person.gedcom?.mergedRecords?.map((record, i) => (
        <RawRecord key={i} record={record} />
      ))}
      {families.map(
        (f) =>
          f.gedcom && (
            <div key={f.id}>
              {f.gedcom.record && <RawRecord record={f.gedcom.record} />}
              {f.gedcom.mergedRecords?.map((record, i) => (
                <RawRecord key={i} record={record} />
              ))}
            </div>
          ),
      )}
    </div>
  );
}

export function SourcesView() {
  const { t } = useTranslation();
  const nameOf = useNameOf();
  const tree = useApp((s) => s.session!.history.present.active);
  const sources = useMemo(() => [...sourcesOf(tree)], [tree]);
  const [query, setQuery] = usePageState('query', '');
  const scroll = usePageScroll<HTMLElement>('collection');
  const [expanded, setExpanded] = usePageState<string[]>('expanded', []);
  const matching = sources.filter(([id, s]) =>
    [id, s.name, child(s.record, 'AUTH')?.value].join(' ').toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="collection" ref={scroll}>
      <h2>
        {t('library.sources')} · {sources.length}
      </h2>
      <p className="muted">
        {t('library.citations')} · {sources.reduce((n, [, s]) => n + s.citations.length, 0)}
      </p>
      <input
        className="collection-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('common.search')}
      />
      {!matching.length && <p className="muted">{t('library.noSources')}</p>}
      {matching.map(([id, s]) => (
        <details
          className="source-card"
          key={id}
          open={expanded.includes(id)}
          onToggle={(event) => {
            const open = event.currentTarget.open;
            setExpanded((ids) => (ids.includes(id) === open ? ids : open ? [...ids, id] : ids.filter((k) => k !== id)));
          }}
        >
          <summary>
            <BookOpenText size={18} />
            {s.name}{' '}
            <small>
              {id} · {s.citations.length}
            </small>
          </summary>
          <p>{child(s.record, 'AUTH')?.value}</p>
          <p>{child(s.record, 'TEXT')?.value}</p>
          {s.citations.map((c, i) => (
            <button
              className="source-link"
              key={i}
              onClick={() => {
                select(c.personId, 'records');
                setView({ mode: 'list' });
              }}
            >
              <Avatar person={tree.people[c.personId]} size={30} />
              <span>
                {nameOf(tree.people[c.personId])}
                <small>
                  {c.tag} · {c.detail}
                </small>
              </span>
            </button>
          ))}
          {s.record && <RawRecord record={s.record} />}
        </details>
      ))}
    </section>
  );
}

export function MediaView() {
  const { t } = useTranslation();
  const tree = useApp((s) => s.session!.history.present.active);
  const media = useApp((s) => s.session!.media);
  const nameOf = useNameOf();
  const [query, setQuery] = usePageState('query', '');
  const scroll = usePageScroll<HTMLElement>('collection');
  const items = Object.values(tree.people).filter(
    (p) =>
      (p.photos?.length || p.attachments?.length) &&
      [
        nameOf(p),
        ...(p.attachments ?? []).map((f) => f.name),
        ...(p.photos ?? []).map((f) => [f.name, f.caption].join(' ')),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <section className="collection" ref={scroll}>
      <h2>{t('library.media')}</h2>
      <input
        type="search"
        className="collection-search"
        placeholder={t('common.search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!items.length && <p className="muted">{t('library.noMedia')}</p>}
      <div className="media-catalog">
        {items.map((p) => (
          <article key={p.id} className="media-person">
            <button
              className="link-btn"
              onClick={() => {
                select(p.id, p.photos?.length ? 'photos' : 'records');
                setView({ mode: 'list' });
              }}
            >
              {p.photos?.length ? <Camera size={16} /> : <FolderOpen size={16} />} {nameOf(p)}
            </button>
            <div className="media-strip">
              {p.photos?.map((ph) => (
                <a
                  key={ph.id}
                  href={urlFor(media[ph.id])}
                  download={ph.name ?? ph.id + '.' + ph.mime.split('/')[1]}
                  title={t('library.original')}
                >
                  <img loading="lazy" src={urlFor(media[ph.id])} alt={ph.caption ?? ph.name ?? nameOf(p)} />
                  <Download size={14} />
                </a>
              ))}
            </div>
            {p.attachments?.map((f) => (
              <FileRow key={f.id} file={f} />
            ))}
          </article>
        ))}
      </div>
    </section>
  );
}
