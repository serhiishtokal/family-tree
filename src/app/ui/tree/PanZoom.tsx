import { Map as MapIcon, Maximize2, Minus, Network, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CARD_W, CARD_H, type Bounds } from '../../layout/types';
import { setView, useView } from '../../state/view';
import { showWholeTree, useApp } from '../../state/store';
import { positionOf, rememberPosition, type Navigation } from '../../state/navigation';

// Холст с перемещением и масштабом (без внешних библиотек):
//  - тянуть мышью / пальцем — двигать схему;
//  - колесо — масштаб вокруг курсора; два пальца — щипок;
//  - клавиши: + − 0 (вписать) и стрелки, когда холст в фокусе.
// Содержимое рисуется функцией children(viewport) — ей передаётся видимая область
// в координатах схемы, чтобы рисовать только то, что видно.
// Мини-карта в углу показывает всё древо и рамку «где я»; по ней можно щёлкать и тянуть.

export interface Viewport {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  scale: number;
}

interface Transform {
  x: number;
  y: number;
  k: number;
  fitted?: boolean;
  framed?: boolean;
}

interface Branch {
  id: string;
  x: number;
  y: number;
  bounds: Bounds;
}

/** Прямоугольник для мини-карты (карточка в координатах схемы) */
export interface MinimapRect {
  x: number;
  y: number;
  w: number;
  h: number;
  color?: string;
}

export interface CenterRequest {
  x: number;
  y: number;
  /** Меняется при каждом запросе — по нему понимаем, что нужно центрировать снова */
  seq: string;
}

const MIN_K = 0.00001;
const MAX_K = 2.5;
const DRAG_THRESHOLD = 5;
/** Запас вокруг экрана, чтобы при перемещении края не «мигали» */
const CULL_MARGIN = 300;

const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

// Shift as little as possible. If one axis cannot contain the whole family
// at the user's zoom, keep the selected card visible on that axis.
function revealBranch(branch: Branch, size: { w: number; h: number }, view: Transform): Transform {
  const { bounds, x, y } = branch;
  const { k } = view;
  function shift(start: number, end: number, length: number, center: number, card: number, offset: number) {
    const padding = 22;
    if ((end - start) * k > length - 2 * padding) {
      start = center - card / 2;
      end = center + card / 2;
    }
    const min = padding - start * k,
      max = length - padding - end * k;
    return min > max ? length / 2 - center * k : Math.max(min, Math.min(max, offset));
  }
  return {
    k,
    x: shift(bounds.minX, bounds.maxX, size.w, x, CARD_W, view.x),
    y: shift(bounds.minY, bounds.maxY, size.h, y, CARD_H, view.y),
  };
}

// A deliberate focus or a profile bookmark should show the two nearest
// generations when they fit at a readable scale. Manual zoom stays independent.
function frameBranch(branch: Branch, size: { w: number; h: number }, zoom: number): Transform {
  const { bounds, x, y } = branch;
  const fit = Math.min(
    (size.w - 44) / (bounds.maxX - bounds.minX),
    (size.h - 44) / (bounds.maxY - bounds.minY),
  );
  const k = Math.min(zoom, Math.max(0.65, fit));
  return { ...revealBranch(branch, size, { k, x: size.w / 2 - x * k, y: size.h / 2 - y * k }), framed: true };
}

export function PanZoom({
  bounds,
  center,
  branch,
  anchor,
  children,
  label,
  onBackgroundClick,
  cardChart,
  minimap,
}: {
  bounds: Bounds;
  center: CenterRequest | null;
  branch?: Branch;
  // Use the focused card as a stable reference even while centered on a relationship path.
  anchor: CenterRequest | null;
  children: (vp: Viewport) => ReactNode;
  label: string;
  cardChart: boolean;
  /** Щелчок по пустому месту (не по карточке и без перетаскивания) */
  onBackgroundClick?: () => void;
  /** Карточки для мини-карты; без них мини-карты нет */
  minimap?: MinimapRect[];
}) {
  const { minimap: showMinimap, chart } = useView();
  const navigation = useApp((s) => s.session!.navigation);
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  // Пока настоящий размер холста не измерен, центрировать бессмысленно
  const [measured, setMeasured] = useState(false);
  const [tf, setTf] = useState<Transform>({ x: 400, y: 300, k: 1 });

  // Размер холста
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      setSize({ w: el.clientWidth, h: el.clientHeight });
      setMeasured(true);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A fitted view follows the chart bounds on resize. Manual zoom and pan
  // keep their position relative to the center of the canvas instead.
  const { minX, minY, maxX, maxY } = bounds;
  const fitted = useMemo<Transform>(() => {
    const k = clampK(Math.min(size.w / (maxX - minX + 80), size.h / (maxY - minY + 80), 1));
    return {
      x: size.w / 2 - ((minX + maxX) / 2) * k,
      y: size.h / 2 - ((minY + maxY) / 2) * k,
      k,
      fitted: true,
    };
  }, [minX, minY, maxX, maxY, size.w, size.h]);
  const lastSize = useRef(size);
  const lastSeq = useRef<string | null>(null);
  const lastVisit = useRef<Navigation | null>(null);
  const lastBranch = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    if (!measured || !center) return;
    const old = lastSize.current;
    lastSize.current = size;
    const changedVisit = lastVisit.current !== navigation;
    const changedBranch = lastBranch.current !== branch?.id;
    lastBranch.current = branch?.id;
    if (!changedVisit && center.seq === lastSeq.current) {
      setTf((cur) => {
        if (cur.fitted) return fitted;
        const resized = old.w !== size.w || old.h !== size.h;
        // Switching profiles in the same canvas should never pan or zoom.
        // Leave automatic framing when the user leaves the focused person.
        if (!resized) return changedBranch && cur.framed ? { ...cur, framed: false } : cur;
        const shifted = { ...cur, x: cur.x + (size.w - old.w) / 2, y: cur.y + (size.h - old.h) / 2 };
        if (!branch) return shifted;
        if (cur.framed && !changedBranch) return frameBranch(branch, size, cur.k);
        return revealBranch(branch, size, shifted);
      });
      return;
    }
    const first = lastSeq.current === null;
    lastSeq.current = center.seq;
    lastVisit.current = navigation;
    const saved = changedVisit ? positionOf(navigation) : undefined;
    if (saved && anchor) {
      setTf(saved.fitted ? fitted : {
        k: saved.scale,
        x: size.w / 2 - anchor.x * saved.scale + saved.dx,
        y: size.h / 2 - anchor.y * saved.scale + saved.dy,
      });
      return;
    }
    const focusPerson = changedVisit && navigation.frame === 'person';
    const minimum = cardChart ? (size.w <= 480 ? 1 : 0.85) : 0.5;
    if (!focusPerson && (chart === 'all' || (first && fitted.k >= minimum))) {
      setTf(fitted);
      return;
    }
    setTf((cur) => {
      const k = first ? minimum : Math.max(cur.k, minimum);
      if (focusPerson && branch) return frameBranch(branch, size, k);
      return { x: size.w / 2 - center.x * k, y: size.h / 2 - center.y * k, k };
    });
  }, [center, anchor, branch, size, measured, fitted, cardChart, chart, navigation]);

  useLayoutEffect(() => {
    if (!measured || !anchor) return;
    rememberPosition(navigation, {
      scale: tf.k,
      dx: tf.x + anchor.x * tf.k - size.w / 2,
      dy: tf.y + anchor.y * tf.k - size.h / 2,
      fitted: tf.fitted,
    });
  }, [navigation, tf, size, measured, anchor]);

  const zoomAt = useCallback((factor: number, px: number, py: number) => {
    setTf((cur) => {
      const k = clampK(cur.k * factor);
      const f = k / cur.k;
      return { k, x: px - (px - cur.x) * f, y: py - (py - cur.y) * f };
    });
  }, []);

  const fit = () => setTf(fitted);

  // Колесо: слушатель «не пассивный», иначе нельзя отменить прокрутку страницы
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      // Тачпад с зажатым Ctrl даёт мелкие шаги — масштабируем плавно
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomAt(factor, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // Перетаскивание и щипок
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; dragging: boolean; pinchDist?: number } | null>(null);
  const suppressClick = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      gesture.current = { startX: e.clientX, startY: e.clientY, dragging: false };
      suppressClick.current = false;
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { startX: 0, startY: 0, dragging: true, pinchDist: Math.hypot(a!.x - b!.x, a!.y - b!.y) };
      suppressClick.current = true;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    const g = gesture.current;
    if (!prev || !g) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size >= 2 && g.pinchDist) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const r = ref.current!.getBoundingClientRect();
      zoomAt(dist / g.pinchDist, (a!.x + b!.x) / 2 - r.left, (a!.y + b!.y) / 2 - r.top);
      g.pinchDist = dist;
      return;
    }

    if (!g.dragging && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > DRAG_THRESHOLD) {
      g.dragging = true;
      suppressClick.current = true;
      // Захват указателя только когда точно тянем — иначе клик по карточке не дойдёт
      ref.current?.setPointerCapture(e.pointerId);
    }
    if (g.dragging) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      setTf((cur) => ({ k: cur.k, x: cur.x + dx, y: cur.y + dy }));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const STEP = 80;
    const cx = size.w / 2;
    const cy = size.h / 2;
    switch (e.key) {
      case '+':
      case '=':
        zoomAt(1.25, cx, cy);
        break;
      case '-':
        zoomAt(0.8, cx, cy);
        break;
      case '0':
        fit();
        break;
      case 'ArrowLeft':
        setTf((c) => ({ ...c, fitted: false, framed: false, x: c.x + STEP }));
        break;
      case 'ArrowRight':
        setTf((c) => ({ ...c, fitted: false, framed: false, x: c.x - STEP }));
        break;
      case 'ArrowUp':
        setTf((c) => ({ ...c, fitted: false, framed: false, y: c.y + STEP }));
        break;
      case 'ArrowDown':
        setTf((c) => ({ ...c, fitted: false, framed: false, y: c.y - STEP }));
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const viewport: Viewport = {
    minX: (-tf.x - CULL_MARGIN) / tf.k,
    minY: (-tf.y - CULL_MARGIN) / tf.k,
    maxX: (size.w - tf.x + CULL_MARGIN) / tf.k,
    maxY: (size.h - tf.y + CULL_MARGIN) / tf.k,
    scale: tf.k,
  };

  // Мини-карта нужна, только если древо не помещается на экране целиком
  const treeW = bounds.maxX - bounds.minX;
  const treeH = bounds.maxY - bounds.minY;
  const overflows = treeW * tf.k > size.w - 20 || treeH * tf.k > size.h - 20;
  const centerOn = (x: number, y: number) => setTf((cur) => ({ k: cur.k, x: size.w / 2 - x * cur.k, y: size.h / 2 - y * cur.k }));

  return (
    <div
      ref={ref}
      className="canvas"
      tabIndex={0}
      role="application"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={(e) => {
        // После перетаскивания клик не должен выбирать карточку
        if (suppressClick.current) {
          e.stopPropagation();
          suppressClick.current = false;
        }
      }}
      onKeyDown={onKeyDown}
    >
      <svg
        className="canvas-svg"
        width={size.w}
        height={size.h}
        onClick={(e) => {
          if (e.target === e.currentTarget) onBackgroundClick?.();
        }}
      >
        <g transform={`translate(${tf.x} ${tf.y}) scale(${tf.k})`}>{children(viewport)}</g>
      </svg>
      {minimap && showMinimap && overflows && size.w > 480 && (
        <Minimap
          rects={minimap}
          bounds={bounds}
          view={{ x: -tf.x / tf.k, y: -tf.y / tf.k, w: size.w / tf.k, h: size.h / tf.k }}
          onMove={centerOn}
          label={t('zoom.minimap')}
        />
      )}
      <div className="zoom-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="whole-tree" onClick={showWholeTree}>
          <Network size={16} aria-hidden="true" /> {t('zoom.whole')}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => zoomAt(1.25, size.w / 2, size.h / 2)}
          title={t('zoom.in')}
          aria-label={t('zoom.in')}
        >
          <Plus size={18} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => zoomAt(0.8, size.w / 2, size.h / 2)}
          title={t('zoom.out')}
          aria-label={t('zoom.out')}
        >
          <Minus size={18} strokeWidth={1.75} />
        </button>
        <button type="button" className="icon-btn" onClick={fit} title={t('zoom.fit')} aria-label={t('zoom.fit')}>
          <Maximize2 size={16} strokeWidth={1.75} />
        </button>
        {minimap && (
          <button
            type="button"
            className={showMinimap ? 'icon-btn active' : 'icon-btn'}
            onClick={() => setView({ minimap: !showMinimap })}
            title={t('zoom.minimap')}
            aria-label={t('zoom.minimap')}
            aria-pressed={showMinimap}
          >
            <MapIcon size={16} strokeWidth={1.75} />
          </button>
        )}
        <button className="zoom-level icon-btn" title={t('library.reset')} onClick={() => zoomAt(1 / tf.k, size.w / 2, size.h / 2)}>
          {tf.k < 0.005 ? '<1' : Math.round(tf.k * 100)}%
        </button>
      </div>
    </div>
  );
}

const MINI_W = 180;
const MINI_H = 120;

/** Мини-карта: всё древо в маленьком масштабе + рамка видимой области */
function Minimap({
  rects,
  bounds,
  view,
  onMove,
  label,
}: {
  rects: MinimapRect[];
  bounds: Bounds;
  view: { x: number; y: number; w: number; h: number };
  onMove: (x: number, y: number) => void;
  label: string;
}) {
  const pad = 40;
  const bw = bounds.maxX - bounds.minX + pad * 2;
  const bh = bounds.maxY - bounds.minY + pad * 2;
  const m = Math.min(MINI_W / bw, MINI_H / bh);
  const w = Math.max(40, bw * m);
  const h = Math.max(30, bh * m);
  const dragging = useRef(false);

  // Точка на мини-карте → координаты схемы
  const toChart = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: bounds.minX - pad + ((e.clientX - r.left) / r.width) * bw,
      y: bounds.minY - pad + ((e.clientY - r.top) / r.height) * bh,
    };
  };

  return (
    <svg
      className="minimap"
      width={w}
      height={h}
      viewBox={`${bounds.minX - pad} ${bounds.minY - pad} ${bw} ${bh}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        e.stopPropagation();
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = toChart(e);
        onMove(p.x, p.y);
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        e.stopPropagation();
        const p = toChart(e);
        onMove(p.x, p.y);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        dragging.current = false;
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {rects.map((r, i) => (
        <rect
          key={i}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          rx={12}
          className="minimap-card"
          style={r.color ? { fill: r.color } : undefined}
        />
      ))}
      <rect x={view.x} y={view.y} width={view.w} height={view.h} className="minimap-view" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
