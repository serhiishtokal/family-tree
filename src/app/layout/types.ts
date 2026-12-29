import type { PersonId } from '../model/types';

// Размеры карточек и отступы схемы (в «единицах схемы», при масштабе 1 — пиксели).
export const CARD_W = 180;
export const CARD_H = 72;
/** Между соседними ветками */
export const H_GAP = 28;
/** Между супругами */
export const COUPLE_GAP = 20;
/** Между поколениями */
export const V_GAP = 64;
export const ROW = CARD_H + V_GAP;
// In the whole tree, long connectors share the gap with missing-parent buttons.
export const WHOLE_ROW = CARD_H + 94;

export type CardRole = 'main' | 'spouse' | 'sibling' | 'halfSibling';

/** Карточка человека на схеме (x, y — левый верхний угол) */
export interface CardBox {
  key: string;
  personId: PersonId;
  x: number;
  y: number;
  role: CardRole;
  /** Человек уже нарисован в другом месте схемы — эта карточка-«ссылка» (пунктир) */
  duplicate?: boolean;
  /** Есть родители / дети, не показанные из-за ограничения поколений */
  moreAbove?: boolean;
  moreBelow?: boolean;
  /** Горизонтальная схема: h — предки слева, потомки справа; hr — зеркально */
  dir?: 'h' | 'hr';
}

export type Point = [number, number];

export interface LinkLine {
  key: string;
  points: Point[];
  /** Family and child served by this connector, when applicable. */
  familyId?: string;
  childId?: PersonId;
  /** Parents at the endpoints. The middle point is the junction to their children. */
  pair?: [PersonId, PersonId];
  /** Shared segments to follow before reaching this child's own line. */
  lead?: Point[];
  /** Пунктир: развод, приёмный ребёнок, единокровные братья/сёстры */
  dashed?: boolean;
}

export function transformLine(line: LinkLine, map: (point: Point) => Point): LinkLine {
  return { ...line, points: line.points.map(map), lead: line.lead?.map(map) };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ChartLayout {
  paths?: {cls:string; d:string}[];
  /** Individual connectors for layouts that batch the base drawing into paths. */
  connectors?: LinkLine[];
  cards: CardBox[];
  lines: LinkLine[];
  bounds: Bounds;
}

export function boundsOf(cards: CardBox[]): Bounds {
  if (!cards.length) return { minX: 0, minY: 0, maxX: CARD_W, maxY: CARD_H };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of cards) {
    minX = Math.min(minX, c.x);
    minY = Math.min(minY, c.y);
    maxX = Math.max(maxX, c.x + CARD_W);
    maxY = Math.max(maxY, c.y + CARD_H);
  }
  return { minX, minY, maxX, maxY };
}
