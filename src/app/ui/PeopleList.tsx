import { Star, UserPlus } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { addPerson } from '../model/ops';
import { approxYear } from '../model/dates';
import { matchesQuery, sortKey, parentFamiliesOf, unionsOf, isLiving } from '../model/queries';
import type { PersonId, TreeData } from '../model/types';
import { apply, getState, select, useApp } from '../state/store';
import { lifespan, useNameOf } from './format';
import { usePageState, usePageScroll } from '../state/pages';
import { Avatar } from './media';

export function PeopleList() {
  const { t } = useTranslation();
  const tree = useApp((s) => s.session!.history.present.active);
  const selectedId = useApp((s) => s.session!.selectedId);
  const nameOf = useNameOf();
  const [query, setQuery] = usePageState('query', '');

  const [filter, setFilter] = usePageState('filter', 'all');
  const [sort, setSort] = usePageState('sort', 'name');
  const [page, setPage] = usePageState('page', 0);
  const scroll = usePageScroll<HTMLUListElement>('people');
  const search = useDeferredValue(query);
  const people = useMemo(
    () =>
      Object.values(tree.people)
        .filter(
          (p) =>
            matchesQuery(p, search) &&
            (filter === 'unlinked'
              ? !parentFamiliesOf(tree, p.id).length && !unionsOf(tree, p.id).length
              : filter === 'photos'
                ? p.photos?.length
                : filter === 'deceased'
                  ? !isLiving(p)
                  : true),
        )
        .sort((a, b) =>
          sort === 'year'
            ? (approxYear(a.birth?.date) ?? Infinity) - (approxYear(b.birth?.date) ?? Infinity)
            : sort === 'id'
              ? (a.gedcom?.xref ?? a.id).localeCompare(b.gedcom?.xref ?? b.id, 'en', { numeric: true })
              : sortKey(a).localeCompare(sortKey(b)),
        ),
    [tree, search, filter, sort],
  );
  const last = Math.max(0, Math.ceil(people.length / 100) - 1),
    current = Math.min(page, last);
  const total = Object.keys(tree.people).length;

  return (
    <aside className="people-panel">
      <div className="people-head">
        <h2>
          {t('people.title')} <span className="muted">({total})</span>
        </h2>
        <button type="button" className="btn btn-primary btn-small" onClick={() => addEmptyPerson()}>
          <UserPlus size={15} strokeWidth={1.75} /> {t('people.add')}
        </button>
      </div>

      {total === 0 ? (
        <div className="empty">
          <p>{t('people.empty')}</p>
          <p className="muted small">{t('people.emptyHint')}</p>
          <button type="button" className="btn btn-primary" onClick={() => addEmptyPerson()}>
            {t('people.addFirst')}
          </button>
        </div>
      ) : (
        <>
          <input
            type="search"
            className="search"
            placeholder={t('people.searchPlaceholder')}
            aria-label={t('common.search')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
          <div className="people-filters">
            <select
              aria-label={t('library.filter')}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              {['all', 'unlinked', 'photos', 'deceased'].map((k) => (
                <option key={k} value={k}>
                  {t('library.' + k)}
                </option>
              ))}
            </select>
            <select
              aria-label={t('library.sort')}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(0);
              }}
            >
              {['name', 'year', 'id'].map((k) => (
                <option key={k} value={k}>
                  {t('library.' + k)}
                </option>
              ))}
            </select>
          </div>
          {last > 0 && (
            <div className="pagination">
              <button className="btn btn-small" disabled={!current} onClick={() => setPage(current - 1)}>
                ←
              </button>
              {current + 1} / {last + 1} · {people.length}
              <button
                className="btn btn-small"
                disabled={current === last}
                onClick={() => setPage(current + 1)}
              >
                →
              </button>
            </div>
          )}
          <ul key={current} ref={scroll} className="people-list">
            {people.slice(current * 100, current * 100 + 100).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={p.id === selectedId ? 'person-row selected' : 'person-row'}
                  onClick={() => select(p.id)}
                >
                  <Avatar person={p} size={28} />
                  <span className="person-row-name">
                    {nameOf(p)}
                    <small className="muted list-detail">
                      {[p.gedcom?.xref ?? p.id, p.birth?.place].filter(Boolean).join(' · ')}
                    </small>
                    {p.id === tree.rootPersonId && (
                      <Star
                        size={13}
                        className="root-mark"
                        fill="currentColor"
                        aria-label={t('people.root')}
                      />
                    )}
                  </span>
                  <span className="muted small">{lifespan(p)}</span>
                </button>
              </li>
            ))}
            {people.length === 0 && <li className="muted empty-small">{t('people.notFound')}</li>}
          </ul>
        </>
      )}
    </aside>
  );
}

/** Добавить пустого человека, выбрать его и поставить курсор в поле «Имя» */
export function addEmptyPerson(): void {
  let id: PersonId | undefined;
  apply((tree: TreeData) => {
    const r = addPerson(tree);
    id = r.id;
    return r.tree;
  });
  if (id && getState().session) {
    select(id);
    requestAnimationFrame(() => document.getElementById('field-given')?.focus());
  }
}
