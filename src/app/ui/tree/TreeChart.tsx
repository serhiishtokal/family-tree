import { layout as classicLayout } from '../../../visualization/layout';
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { layoutArtAncestors, layoutArtFull, layoutArtTree, type ArtTreeLayout } from '../../layout/artTreeLayout';
import { layoutArtGrove } from '../../layout/artGroveLayout';
import { countDescendants, descendantRoots } from '../../model/generations';
import { lineage, lineageLines, nearestAncestors, type Lineage, type LineageRole } from '../../layout/lineage';
import { layoutButterfly } from '../../layout/butterflyLayout';
import { FAN_CENTER_R, layoutCircle, layoutFan, type FanSegment } from '../../layout/fanLayout';
import { layoutAll, layoutAncestors, layoutDescendants, layoutFamily } from '../../layout/treeLayout';
import { boundsOf, CARD_H, CARD_W, type Bounds, type CardBox, type ChartLayout } from '../../layout/types';
import type { Person, TreeData } from '../../model/types';
import { select, setFocus, useApp } from '../../state/store';
import { fitsProfileBesideChart, ROTATABLE, useView, type ChartKind, type ColorMode, type ShowOptions } from '../../state/view';
import { avatarGeometry } from '../../file/images';
import { computeIssues } from '../../model/checks';
import { setHighlight, useUi } from '../../state/ui';
import { lineKinds, surnameColors, surnameKey, type LineKind } from '../../layout/colors';
import { lifespan, shownNames, useNameOf } from '../format';
import { childrenOf, joinName } from '../../model/queries';
import { genderSurname } from '../../model/names';
import { urlFor } from '../media';
import { useAddRelative, type RelativeKind } from '../useAddRelative';
import { ArtTreeContent } from './ArtTree';
import { CardContextMenu, CardTools, ParentSlots, QuickAdd } from './CardActions';
import { contextMenuHandlers } from './cardEvents';
import { PanZoom, type MinimapRect, type Viewport } from './PanZoom';
import { X } from 'lucide-react';

// Схема древа: считает раскладку для выбранного вида и рисует карточки и линии.
// Клик — выбрать человека (откроется его карточка), двойной клик — сделать центром схемы.

export function TreeChart() {
  const { t } = useTranslation();
  const tree = useApp((s) => s.session!.history.present.active);
  const focusId = useApp((s) => s.session!.focusId);
  const selectedId = useApp((s) => s.session!.selectedId);
  const view = useView();

  const focus = focusId && tree.people[focusId] ? focusId : tree.rootPersonId;

  const horizontal = view.horizontal && ROTATABLE.includes(view.chart);
  const highlight = useUi((s) => s.highlight);
  const trace = useMemo(() => lineage(tree, highlight ? undefined : selectedId), [tree, selectedId, highlight]);
  // Selection only affects the overlay. Rebuild geometry on focus or chart changes.
  const layout = useMemo(
    () =>
      focus
        ? computeLayout(tree, view.chart, focus, view.up, view.down, horizontal, {
            mode: view.artMode,
            up: view.artUp,
            descRoot: view.artDescRoot?.focus === focus ? view.artDescRoot.root : undefined,
          })
        : null,
    [tree, view.chart, focus, view.up, view.down, horizontal, view.artMode, view.artUp, view.artDescRoot],
  );

  const { add, dialog } = useAddRelative();
  const nameOf = useNameOf();
  const tints = useTints(tree, focus, view.color);

  // Мини-карта: упрощённые прямоугольники карточек (для веера не нужна — он компактный)
  const minimap = useMemo<MinimapRect[] | undefined>(
    () =>
      layout?.kind === 'cards'
        ? layout.chart.cards.map((c) => ({ x: c.x, y: c.y, w: CARD_W, h: CARD_H, color: tints?.get(c.personId) }))
        : layout?.kind === 'art'
          ? layout.art.nodes.map((n) => ({ x: n.x - n.r, y: n.y - n.r, w: n.r * 2, h: n.r * 2, color: tints?.get(n.personId) }))
          : undefined,
    [layout, tints],
  );

  // Frame the nearest ancestors even when the highlighted line is much longer.
  const branch = useMemo(() => {
    if (view.chart !== 'all' || layout?.kind !== 'cards' || !focus || highlight) return;
    const id = selectedId ?? focus;
    const ids = nearestAncestors(tree, id);
    const cards = layout.chart.cards.filter(c => !c.duplicate && (c.personId === id || ids.has(c.personId)));
    const person = cards.find(c => c.personId === id);
    if (!person) return;
    const bounds = boundsOf(cards);
    if (!horizontal) bounds.minY -= 44;
    return { id, x: person.x + CARD_W / 2, y: person.y + CARD_H / 2, bounds };
  }, [tree, layout, focus, selectedId, view.chart, horizontal, highlight]);

  if (!focus || !layout) return null;

  // Центрируем на человеке-центре при смене центра или вида (но не при каждой правке)
  // При подсветке пути — центр на середине пути, иначе на человеке-центре
  const seq = `${view.chart}:${horizontal ? 'h' : 'v'}:${focus}`;
  const anchor =
    layout.kind === 'fan'
      ? { x: 0, y: layout.fan.full ? 0 : -layout.fan.radius / 2, seq }
      : layout.kind === 'art'
        ? (artCenter(layout.art, focus, seq) ?? { x: 0, y: (layout.bounds.minY + layout.bounds.maxY) / 2, seq })
        : centerOf(layout.chart, focus, seq);
  const center =
    layout.kind === 'cards' && highlight ? (centerOfPath(layout.chart, highlight.ids, seq + ':' + highlight.label) ?? anchor) : anchor;

  return (
    <>
      <PanZoom
        cardChart={layout.kind === 'cards'}
        bounds={layout.kind === 'cards' && !horizontal ? { ...layout.bounds, minY: layout.bounds.minY - 44 } : layout.bounds}
        center={center}
        branch={branch}
        anchor={anchor}
        label={t('tree.canvasLabel')}
        onBackgroundClick={() => select(undefined)}
        minimap={minimap}
      >
        {(vp) =>
          layout.kind === 'fan' ? (
            <FanContent tree={tree} fan={layout.fan} selectedId={selectedId} trace={trace} tints={tints} />
          ) : layout.kind === 'art' ? (
            <ArtTreeContent tree={tree} layout={layout.art} vp={vp} selectedId={selectedId} trace={trace} focusId={focus} tints={tints} onQuickAdd={add} />
          ) : (
            <CardsContent tree={tree} chart={layout.chart} vp={vp} selectedId={selectedId} trace={trace} focusId={focus} onQuickAdd={add} tints={tints} />
          )
        }
      </PanZoom>
      <ColorLegend tree={tree} mode={view.color} layout={layout} />
      {layout.kind === 'art' && layout.art.mode === 'descendants' && layout.art.rootId !== focus && tree.people[layout.art.rootId] && (
        <div className="path-chip art-caption" role="status">
          <span>
            {childrenOf(tree, focus).length
              ? t('tree.descOf', { name: nameOf(tree.people[layout.art.rootId]), count: countDescendants(tree).get(layout.art.rootId) ?? 0 })
              : t('tree.descNoChildren', {
                  person: nameOf(tree.people[focus]),
                  name: nameOf(tree.people[layout.art.rootId]),
                  count: countDescendants(tree).get(layout.art.rootId) ?? 0,
                })}
          </span>
          {!childrenOf(tree, focus).length && (
            <button type="button" className="chip-btn" onClick={() => add(focus, 'child')}>
              {t('tree.addChild')}
            </button>
          )}
        </div>
      )}
      {highlight && (
        <div className="path-chip" role="status">
          <span>{highlight.label}</span>
          <button type="button" className="icon-btn" onClick={() => setHighlight(null)} title={t('common.close')} aria-label={t('common.close')}>
            <X size={14} strokeWidth={2} />
          </button>
        </div>
      )}
      {dialog}
      <CardContextMenu onAdd={add} />
    </>
  );
}

/** Цвет линии (отцовская, материнская, своя) — переменные темы */
const LINE_COLOR: Record<LineKind, string> = {
  paternal: 'var(--line-paternal)',
  maternal: 'var(--line-maternal)',
  own: 'var(--line-own)',
};

/** Цвета карточек для выбранного режима окраски; undefined — по полу (как раньше, через CSS) */
export function useTints(tree: TreeData, focusId: string | undefined, mode: ColorMode): Map<string, string> | undefined {
  return useMemo(() => {
    if (mode === 'sex' || !focusId) return undefined;
    const out = new Map<string, string>();
    // Кто не попал ни в одну группу (супруги, люди без фамилии) — нейтральный серый,
    // чтобы цвет пола не путался с цветами линий
    for (const id of Object.keys(tree.people)) out.set(id, 'var(--sex-u)');
    if (mode === 'line') {
      for (const [id, kind] of lineKinds(tree, focusId)) out.set(id, LINE_COLOR[kind]);
    } else {
      const palette = surnameColors(tree);
      for (const p of Object.values(tree.people)) {
        const c = palette.get(surnameKey(p.names.surname) ?? '');
        if (c) out.set(p.id, c);
      }
    }
    return out;
  }, [tree, focusId, mode]);
}

/** Легенда цветов в углу схемы */
function ColorLegend({ tree, mode, layout }: { tree: TreeData; mode: ColorMode; layout: Computed }) {
  const { t } = useTranslation();
  const surnames = useMemo(() => {
    if (mode !== 'surname') return [];
    // Самые частые фамилии среди тех, кто сейчас на схеме (мужская и женская форма — одна запись)
    const ids =
      layout.kind === 'fan'
        ? [layout.fan.rootId, ...layout.fan.segments.map((s) => s.personId)]
        : layout.kind === 'art'
          ? layout.art.nodes.flatMap((n) => [n.personId, ...n.spouses])
          : layout.chart.cards.map((c) => c.personId);
    const palette = surnameColors(tree);
    const count = new Map<string, { label: string; color: string; n: number }>();
    for (const id of new Set(ids)) {
      const sn = tree.people[id]?.names.surname?.trim();
      const key = surnameKey(sn);
      const color = key && palette.get(key);
      if (!sn || !key || !color) continue;
      const cur = count.get(key);
      if (cur) cur.n++;
      else count.set(key, { label: genderSurname(sn, 'M'), color, n: 1 });
    }
    return [...count.values()].sort((a, b) => b.n - a.n).slice(0, 6);
  }, [tree, mode, layout]);
  if (mode === 'sex') return null;
  const items =
    mode === 'line' ? (['paternal', 'maternal', 'own'] as const).map((k) => ({ label: t(`colors.${k}`), color: LINE_COLOR[k] })) : surnames;
  if (items.length === 0) return null;
  return (
    <ul className="color-legend" aria-label={t('colors.legend')}>
      {items.map((i) => (
        <li key={i.label}>
          <span className="legend-dot" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export type Computed =
  | { kind: 'cards'; chart: ChartLayout; bounds: Bounds }
  | { kind: 'fan'; fan: ReturnType<typeof layoutFan>; bounds: Bounds }
  | { kind: 'art'; art: ArtTreeLayout; bounds: Bounds };

/** Настройки «Дерева» для раскладки (печать — без пустых мест «+ отец / + мать») */
/** «Потомки» от предка — без ограничения поколений */
const ALL_GENERATIONS = 100;

export interface ArtOptions {
  mode: 'ancestors' | 'descendants' | 'full' | 'clan';
  up: number;
  /** «Потомки»: от кого растить (выбор в панели); нет — по умолчанию */
  descRoot?: string;
  print?: boolean;
}

export function computeLayout(
  tree: TreeData,
  chart: ChartKind,
  focus: string,
  up: number,
  down: number,
  horizontal = false,
  art: ArtOptions = { mode: 'ancestors', up: 7 },
): Computed {
  if (chart === 'fan' || chart === 'circle') {
    const fan = chart === 'fan' ? layoutFan(tree, focus, up) : layoutCircle(tree, focus, down);
    const r = Math.max(fan.radius, FAN_CENTER_R);
    return { kind: 'fan', fan, bounds: { minX: -r, minY: -r, maxX: r, maxY: fan.full ? r : FAN_CENTER_R } };
  }
  if (chart === 'tree') {
    if (art.mode === 'full') {
      const full = layoutArtFull(tree, focus, art.up, !art.print);
      return { kind: 'art', art: full, bounds: full.bounds };
    }
    if (art.mode === 'clan') {
      const grove = layoutArtGrove(tree, focus);
      return { kind: 'art', art: grove, bounds: grove.bounds };
    }
    if (art.mode === 'ancestors') {
      const anc = layoutArtAncestors(tree, focus, art.up, !art.print);
      return { kind: 'art', art: anc, bounds: anc.bounds };
    }
    // «Потомки»: от самого человека, а если детей нет — от предка с самым большим родом
    // (или от того, кого выбрали в панели). Глубина — чтобы сам человек точно был виден.
    const roots = descendantRoots(tree, focus);
    const chosen = roots.list.find((r) => r.id === art.descRoot) ?? roots.list.find((r) => r.id === roots.best);
    // От предка — все его потомки целиком; от самого человека — сколько поколений выбрано
    const fromAncestor = !!chosen && chosen.id !== focus;
    const desc = layoutArtTree(tree, chosen?.id ?? focus, fromAncestor ? ALL_GENERATIONS : down);
    return { kind: 'art', art: desc, bounds: desc.bounds };
  }
  const layout =
    chart === 'closeFamily' || chart === 'singleTree'
      ? classicLayout(tree, focus, chart === 'singleTree')
      : chart === 'all'
        ? layoutAll(tree, focus, horizontal)
        : chart === 'butterfly'
          ? layoutButterfly(tree, focus, up, down)
          : chart === 'ancestors'
            ? layoutAncestors(tree, focus, up, horizontal)
            : chart === 'descendants'
              ? layoutDescendants(tree, focus, down, horizontal)
              : layoutFamily(tree, focus, up, down, horizontal);
  return { kind: 'cards', chart: layout, bounds: layout.bounds };
}

/** «Дерево» выросло от предка — центрируем на самом человеке, чтобы он не потерялся в кроне */
function artCenter(art: ArtTreeLayout, focus: string, seq: string) {
  if (art.rootId === focus) return null;
  const n = art.nodes.find((x) => x.personId === focus && !x.duplicate);
  return n ? { x: n.x, y: n.y, seq } : null;
}

/** Середина прямоугольника, охватывающего всех людей пути */
function centerOfPath(chart: ChartLayout, ids: string[], seq: string) {
  const set = new Set(ids);
  const cards = chart.cards.filter((c) => set.has(c.personId) && !c.duplicate);
  if (!cards.length) return null;
  const xs = cards.map((c) => c.x);
  const ys = cards.map((c) => c.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs) + CARD_W) / 2,
    y: (Math.min(...ys) + Math.max(...ys) + CARD_H) / 2,
    seq,
  };
}

function centerOf(chart: ChartLayout, focus: string, seq: string) {
  const c = chart.cards.find((x) => x.personId === focus && !x.duplicate) ?? chart.cards[0];
  return c ? { x: c.x + CARD_W / 2, y: c.y + CARD_H / 2, seq } : null;
}

// ─── Карточки и линии ───────────────────────────────────────────────────────

// Opening a side panel immediately would reflow the fitted chart between the
// two clicks. Only defer a mouse preview that would change the canvas width.
function useCardClick(selectedId?: string) {
  const pending = useRef<() => void>(undefined);
  useEffect(() => () => pending.current?.(), [selectedId]);
  return useCallback((id: string, clicks: number) => {
    pending.current?.();
    if (clicks > 1) return;
    if (!clicks || selectedId || !fitsProfileBesideChart()) return select(id);

    // An immediate toolbar action (such as Relationship) uses this selection.
    function finish(event?: PointerEvent) {
      pending.current?.();
      if (event?.target instanceof Element && event.target.closest('.canvas')) return;
      select(id);
    }
    const timer = window.setTimeout(finish, 280);
    window.addEventListener('pointerdown', finish, true);
    pending.current = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', finish, true);
      pending.current = undefined;
    };
  }, [selectedId]);
}

export function CardsContent({
  tree,
  chart,
  vp,
  selectedId,
  trace = lineage(tree),
  focusId,
  print = false,
  onQuickAdd,
  tints,
}: {
  tree: TreeData;
  chart: ChartLayout;
  vp: Viewport;
  selectedId?: string;
  trace?: Lineage;
  focusId: string;
  /** Для печати: без выделения, значков замечаний и упрощения */
  print?: boolean;
  /** Кнопки «+» вокруг выбранной карточки */
  onQuickAdd?: (personId: string, kind: RelativeKind) => void;
  /** Цвета карточек (по линиям или фамилиям) */
  tints?: Map<string, string>;
}) {
  const { show } = useView();
  const onCardClick = useCardClick(selectedId);
  const highlight = useUi((s) => s.highlight);
  const pathIds = useMemo(() => (highlight && !print ? new Set(highlight.ids) : null), [highlight, print]);
  // A single selection may span thousands of links. Batch them by stroke
  // so panning and zooming don't rebuild an SVG element per connector.
  const traced = useMemo(() => {
    const solid: string[] = [], dashed: string[] = [];
    for (const line of lineageLines(chart, trace)) {
      (line.dashed ? dashed : solid).push('M' + line.points.join('L'));
    }
    return { solid: solid.join(''), dashed: dashed.join('') };
  }, [chart, trace]);
  const lineageOverlay = (traced.solid || traced.dashed) && (
    <g className="lineage-lines" aria-hidden="true" strokeWidth={Math.min(4, Math.max(1.4, vp.scale * 4))}>
      {traced.solid && <path d={traced.solid} />}
      {traced.dashed && <path d={traced.dashed} strokeDasharray="6 5" />}
    </g>
  );
  // Рисуем только то, что попадает в видимую область
  const lines = chart.lines.filter((l) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of l.points) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    return maxX >= vp.minX && minX <= vp.maxX && maxY >= vp.minY && minY <= vp.maxY;
  });
  const cards = chart.cards.filter((c) => c.x + CARD_W >= vp.minX && c.x <= vp.maxX && c.y + CARD_H >= vp.minY && c.y - 44 <= vp.maxY);
  const media = useApp((s) => s.session!.media);
  // Значок «!» — у того, о ком замечание проверки
  const issueIds = useMemo(() => new Set(computeIssues(tree).map((i) => i.personIds[0]!)), [tree]);
  // При сильном отдалении текст не читается — рисуем упрощённые карточки
  const paths = chart.paths?.map(({ cls, d }) => <path key={cls} d={d} className={'link classic-' + cls} />);
  const simple = !print && vp.scale < 0.24;
  const compact = !print && vp.scale < 0.55;
  if (!print && vp.scale < 0.35 && cards.length > 250) {
    const rect = (c: CardBox) => 'M' + c.x + ' ' + c.y + 'h' + CARD_W + 'v' + CARD_H + 'h-' + CARD_W + 'Z';
    const marked = trace.selectedId ? cards.filter((c) => c.personId === trace.selectedId || trace.role(c.personId)) : [];
    return (
      <g className="overview" data-cards={cards.length}>
        {paths}
        <path d={lines.map((l) => 'M' + l.points.map((p) => p.join(',')).join('L')).join('')} className="link" fill="none" />
        {lineageOverlay}
        <path
          d={cards.map(rect).join('')}
          fill="var(--accent)"
          opacity={marked.length ? 0.3 : 1}
          onClick={(e) => {
            const matrix = e.currentTarget.getScreenCTM();
            if (!matrix) return;
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
            const item = cards.find((c) => p.x >= c.x && p.x <= c.x + CARD_W && p.y >= c.y && p.y <= c.y + CARD_H);
            if (!item) return;
            if (e.detail === 2) setFocus(item.personId);
            else onCardClick(item.personId, e.detail);
          }}
        />
        {marked.length > 0 && <path d={marked.map(rect).join('')} fill="var(--accent)" pointerEvents="none" />}
      </g>
    );
  }
  // Карточка выбранного человека (основная, не «ссылка») — вокруг неё кнопки «+»
  const selectedBox = selectedId ? cards.find((c) => c.personId === selectedId && !c.duplicate) : undefined;

  return (
    <>
      <defs>
        <clipPath id="ft-avatar">
          <circle cx={AV / 2} cy={AV / 2} r={AV / 2} />
        </clipPath>
      </defs>
      <g className={pathIds ? 'links dimmed' : 'links'}>
        {paths}
        {lines.map((l) => (
          <polyline key={l.key} points={l.points.map((p) => p.join(',')).join(' ')} className={l.dashed ? 'link dashed' : 'link'} />
        ))}
      </g>
      {lineageOverlay}
      {cards.map((c) => {
        const person = tree.people[c.personId];
        if (!person) return null;
        const photo = person.photos?.[0];
        const bytes = photo ? media[photo.id] : undefined;
        return (
          <Card
            key={c.key}
            box={c}
            person={person}
            selected={c.personId === selectedId}
            lineageRole={trace.role(c.personId)}
            focus={c.personId === focusId && !c.duplicate}
            onCardClick={onCardClick}
            compact={compact}
            simple={simple}
            photoUrl={show.photo && bytes && photo ? urlFor(bytes) : undefined}
            show={show}
            hasIssue={!print && issueIds.has(c.personId)}
            tint={tints?.get(c.personId)}
            path={pathIds ? (pathIds.has(c.personId) ? 'in' : 'out') : undefined}
          />
        );
      })}
      {!print &&
        onQuickAdd &&
        vp.scale >= 0.5 &&
        cards.map(
          (c) => !c.duplicate && !c.dir && tree.people[c.personId] && <ParentSlots key={c.key} box={c} tree={tree} onAdd={onQuickAdd} />,
        )}
      {!print &&
        onQuickAdd &&
        vp.scale >= 0.5 &&
        cards.map(
          (c) =>
            !c.duplicate &&
            tree.people[c.personId] && <CardTools key={c.key} box={c} person={tree.people[c.personId]} selected={selectedBox === c} />,
        )}
      {!print && onQuickAdd && vp.scale >= 0.5 && selectedBox && <QuickAdd box={selectedBox} tree={tree} onAdd={onQuickAdd} scale={vp.scale} />}
    </>
  );
}

const MAX_CHARS = 18;
const MAX_CHARS_PHOTO = 11;
/** Диаметр аватара на карточке */
const AV = 44;
const cut = (s: string, n = MAX_CHARS) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const Card = memo(function Card({
  box,
  person,
  selected,
  focus,
  onCardClick,
  lineageRole,
  compact,
  simple,
  photoUrl,
  show,
  hasIssue,
  tint,
  path,
}: {
  box: CardBox;
  person: Person;
  selected: boolean;
  focus: boolean;
  onCardClick: (id: string, clicks: number) => void;
  lineageRole?: LineageRole;
  compact: boolean;
  simple: boolean;
  photoUrl?: string;
  /** Что показывать: отчество, фамилию, годы */
  show: ShowOptions;
  hasIssue: boolean;
  /** Цвет полоски и лёгкая заливка (режимы «по линиям» / «по фамилиям») */
  tint?: string;
  /** Подсветка пути: in — на пути, out — приглушить */
  path?: 'in' | 'out';
}) {
  const { t } = useTranslation();
  const n = shownNames(person);
  const line1 = [n.given, show.patronymic && n.patronymic].filter(Boolean).join(' ') || t('common.unnamed');
  const line2 = show.surname ? (n.surname ?? '') : '';
  // Годы — третьей строкой, а без фамилии — второй
  const yearsY = line2 ? 61 : 42;
  const years = lifespan(person);
  const cls = [
    'card',
    `card-${person.sex}`,
    simple && 'distant',
    lineageRole,
    selected && 'selected',
    focus && 'focus',
    box.duplicate && 'duplicate',
    path === 'in' && 'in-path',
    path === 'out' && 'dimmed',
  ]
    .filter(Boolean)
    .join(' ');
  const title = [n.given, n.patronymic, n.surname].filter(Boolean).join(' ') + (years ? ` (${years})` : '');
  const photo = person.photos?.[0];
  const withPhoto = !!(photo && photoUrl);
  const textX = withPhoto ? 14 + AV + 10 : 16;
  const maxChars = withPhoto ? MAX_CHARS_PHOTO : MAX_CHARS;

  return (
    <g
      className={cls}
      transform={`translate(${box.x} ${box.y})`}
      onClick={(event) => onCardClick(person.id, event.detail)}
      onDoubleClick={() => setFocus(person.id)}
      {...contextMenuHandlers(person.id)}
      aria-label={title || t('common.unnamed')}
    >
      <title>{box.duplicate ? `${title}\n${t('tree.duplicateHint')}` : title}</title>
      <rect
        className="card-bg"
        width={CARD_W}
        height={CARD_H}
        rx={12}
        style={tint && !focus ? { fill: `color-mix(in srgb, ${tint} 10%, var(--surface))` } : undefined}
      />
      <rect className="card-stripe" x={0} y={12} width={tint ? 6 : 4} height={CARD_H - 24} rx={2} style={tint ? { fill: tint } : undefined} />
      {!simple && compact && (
        <text x={14} y={line2 ? 30 : 43} fontSize={20} fontWeight={600}>
          {cut(n.given || line1, 12)}
          {line2 && <tspan x={14} dy={24} fontWeight={400}>{cut(line2, 12)}</tspan>}
        </text>
      )}
      {!compact && (
        <>
          {photo && photoUrl && (
            // Вложенный svg: внутри него координаты 0..AV, и одна общая маска-круг подходит всем карточкам
            <svg x={14} y={(CARD_H - AV) / 2} width={AV} height={AV} overflow="hidden">
              <image href={photoUrl} {...avatarGeometry(photo, AV)} clipPath="url(#ft-avatar)" preserveAspectRatio="none" />
            </svg>
          )}
          <text x={textX} y={24} className="card-name">
            {cut(line1, maxChars)}
          </text>
          {line2 && (
            <text x={textX} y={42} className="card-surname">
              {cut(line2, maxChars)}
            </text>
          )}
          {(show.years || box.duplicate) && (
            <text x={textX} y={yearsY} className="card-years">
              {box.duplicate ? `↪ ${show.years ? years : ''}` : years}
            </text>
          )}
        </>
      )}
      {!simple && hasIssue && (
        <g className="card-issue">
          <title>{t('checks.cardHint')}</title>
          <circle cx={9} cy={5} r={8} />
          <text x={9} y={9} textAnchor="middle">
            !
          </text>
        </g>
      )}
      {box.moreAbove && <MoreMark box={box} up title={t('tree.moreAbove')} onClick={() => setFocus(person.id)} />}
      {box.moreBelow && <MoreMark box={box} up={false} title={t('tree.moreBelow')} onClick={() => setFocus(person.id)} />}
    </g>
  );
});

/** Кружок «есть ещё предки/потомки»: сверху/снизу карточки, в горизонтальной схеме — сбоку */
function MoreMark({ box, up, title, onClick }: { box: CardBox; up: boolean; title: string; onClick: () => void }) {
  // Куда смотрит стрелка: в «h» предки слева, в «hr» — справа
  const side = box.dir === 'h' ? (up ? 'left' : 'right') : box.dir === 'hr' ? (up ? 'right' : 'left') : up ? 'top' : 'bottom';
  const pos = {
    top: { x: CARD_W / 2, y: 0, ch: '▲' },
    bottom: { x: CARD_W / 2, y: CARD_H, ch: '▼' },
    left: { x: 0, y: CARD_H / 2, ch: '◀' },
    right: { x: CARD_W, y: CARD_H / 2, ch: '▶' },
  }[side];
  return (
    <g className="more" onClick={(e) => (e.stopPropagation(), onClick())}>
      <title>{title}</title>
      <circle cx={pos.x} cy={pos.y} r={9} />
      <text x={pos.x} y={pos.y + 4} textAnchor="middle">
        {pos.ch}
      </text>
    </g>
  );
}

// ─── Веер ───────────────────────────────────────────────────────────────────

function arcPath(s: FanSegment): string {
  const p = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  const large = s.end - s.start > Math.PI ? 1 : 0;
  return [
    `M ${p(s.inner, s.start)}`,
    `L ${p(s.outer, s.start)}`,
    `A ${s.outer} ${s.outer} 0 ${large} 1 ${p(s.outer, s.end)}`,
    `L ${p(s.inner, s.end)}`,
    `A ${s.inner} ${s.inner} 0 ${large} 0 ${p(s.inner, s.start)}`,
    'Z',
  ].join(' ');
}

export function FanContent({
  tree,
  fan,
  selectedId,
  trace = lineage(tree),
  tints,
}: {
  tree: TreeData;
  fan: ReturnType<typeof layoutFan>;
  selectedId?: string;
  trace?: Lineage;
  tints?: Map<string, string>;
}) {
  const tintStyle = (id: string) => {
    const c = tints?.get(id);
    return c ? { fill: `color-mix(in srgb, ${c} 22%, var(--surface))` } : undefined;
  };
  const { t } = useTranslation();
  const root = tree.people[fan.rootId];
  return (
    <>
      {fan.segments.map((s) => {
        const person = tree.people[s.personId];
        if (!person) return null;
        const mid = (s.start + s.end) / 2;
        const rMid = (s.inner + s.outer) / 2;
        const arcLen = rMid * (s.end - s.start);
        // Узкие доли — текст вдоль радиуса, широкие — поперёк
        const radial = arcLen < 110;
        // Угол 0..360; текст не должен оказаться вверх ногами ни на одной стороне круга
        const deg = ((((mid * 180) / Math.PI) % 360) + 360) % 360;
        const rotate = radial ? (deg > 90 && deg < 270 ? deg + 180 : deg) : deg > 0 && deg < 180 ? deg - 90 : deg + 90;
        const maxChars = Math.max(3, Math.floor((radial ? s.outer - s.inner - 8 : arcLen - 10) / 7));
        const cls = ['fan-seg', `card-${person.sex}`, person.id === selectedId && 'selected', trace.role(person.id), s.duplicate && 'duplicate']
          .filter(Boolean)
          .join(' ');
        return (
          <g
            key={s.key}
            className={cls}
            onClick={() => select(person.id)}
            onDoubleClick={() => setFocus(person.id)}
            {...contextMenuHandlers(person.id)}
          >
            <title>{[joinName(shownNames(person)), lifespan(person)].filter(Boolean).join(' ')}</title>
            <path d={arcPath(s)} className="fan-bg" style={tintStyle(person.id)} />
            <g transform={`translate(${rMid * Math.cos(mid)} ${rMid * Math.sin(mid)}) rotate(${rotate})`}>
              <text textAnchor="middle" y={radial ? 4 : -4} className="fan-name">
                {cut(shownNames(person).given ?? t('common.unnamed'), maxChars)}
              </text>
              {!radial && (
                <text textAnchor="middle" y={12} className="fan-years">
                  {cut(shownNames(person).surname ?? '', maxChars)}
                </text>
              )}
            </g>
          </g>
        );
      })}
      {root && (
        <g
          className={['fan-root', `card-${root.sex}`, root.id === selectedId && 'selected', trace.role(root.id)].filter(Boolean).join(' ')}
          onClick={() => select(root.id)}
          {...contextMenuHandlers(root.id)}
        >
          <circle r={FAN_CENTER_R} className="fan-bg" style={tintStyle(root.id)} />
          <text textAnchor="middle" y={-6} className="fan-name">
            {cut(shownNames(root).given ?? t('common.unnamed'), 14)}
          </text>
          <text textAnchor="middle" y={12} className="fan-years">
            {cut(shownNames(root).surname ?? '', 14)}
          </text>
          <text textAnchor="middle" y={30} className="fan-years">
            {lifespan(root)}
          </text>
        </g>
      )}
    </>
  );
}
