import type { Diagram } from './layout';
import type { GedNode } from '../core/gedcom';
import { label, lifespan } from '../core/gedcom';
import { state, rec } from '../core/session';
import { esc, $ } from '../ui/dom';
import { CW, CH, layout } from './layout';
import { profileImage } from '../media/photos';
import { ico, notice, btn } from '../ui/controls';
export function selectedCard(p: GedNode) {
  const name = label(p),
    dates = lifespan(p),
    q = graph!.pos.get(p.id)!;
  return (
    '<button class="card' +
    (p.id === state.selected ? ' selected' : '') +
    '" data-act="select" data-id="' +
    esc(p.id) +
    '" style="left:' +
    (q.x - CW / 2) +
    'px;top:' +
    (q.y - CH / 2) +
    'px" title="' +
    esc(name + ' · ' + p.id + ' · Double-click to focus') +
    '">' +
    profileImage(p) +
    '<span class="cardText"><b>' +
    esc(name) +
    '</b><small>' +
    esc(dates || p.id) +
    '</small></span></button>'
  );
}
let graph: Diagram | null = null,
  z = 1,
  tx = 0,
  ty = 0;
export function transform() {
  $('paper').style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + z + ')';
  requestPaint();
  const percent = document.getElementById('percent');
  if (percent) percent.textContent = (z < 0.01 ? '<1' : Math.round(100 * z)) + '%';
}
export const dims = () => ({ w: $('canvas').clientWidth, h: $('canvas').clientHeight });
export function fit() {
  if (!graph) return;
  const { l, r, b, t } = graph.bounds,
    { w, h } = dims();
  z = Math.max(0.00001, Math.min(1.13, (w - 54) / (r - l), (h - 151) / (b - t)));
  tx = w / 2 - ((l + r) * z) / 2;
  ty = h / 2 - ((t + b) * z) / 2;
  transform();
}
export function moveTo(id: string, scale?: number) {
  const q = graph?.pos.get(id);
  if (!q) return;
  const { w, h } = dims();
  z = scale || z;
  tx = w / 2 - q.x * z;
  ty = h / 2 - q.y * z;
  transform();
}
export function zoom(factor: number, x?: number, y?: number) {
  const { w, h } = dims();
  x ??= w / 2;
  y ??= h / 2;
  const next = Math.max(0.00001, Math.min(2.5, z * factor));
  tx = x - ((x - tx) * next) / z;
  ty = y - ((y - ty) * next) / z;
  z = next;
  transform();
}
export function draw(reframe = true) {
  const paper = $('paper');
  if (!state.focus) {
    graph = null;
    mounted.clear();
    paper.innerHTML = '';
    $('mapTools').innerHTML = '';
    $('viewTools').innerHTML =
      '<div class="start">' +
      ico('leaf', 44) +
      '<h2>Start your tree</h2>' +
      notice('Add the first person, then connect their relatives.') +
      btn('add', 'Add first person', 'plus', 'primary') +
      '</div>';
    return;
  }
  const cacheKey = JSON.stringify([state.revision, state.focus, state.mode]);
  if (!graph || cacheKey !== lastLayout) {
    graph = layout(state.D, state.focus, state.mode === 'all');
    const { l, r, t, b } = graph.bounds;
    paper.innerHTML =
      '<svg class="paths" aria-hidden="true" width="' +
      (r - l) +
      '" height="' +
      (b - t) +
      '" style="left:' +
      l +
      'px;top:' +
      t +
      'px" viewBox="' +
      [l, t, r - l, b - t].join(' ') +
      '">' +
      graph.paths +
      '</svg>';
    mounted.clear();
    lastLayout = cacheKey;
    overviewPath = '';
  }

  $('viewTools').innerHTML =
    '<div class="switcher float">' +
    btn('mode', 'Family', '', state.mode === 'family' ? 'chosen' : '', 'family') +
    btn('mode', 'Entire tree', '', state.mode === 'all' ? 'chosen' : '', 'all') +
    '</div>' +
    btn('add', 'Add person', 'plus', 'float addPerson');
  $('mapTools').innerHTML =
    '<div class="float compact">' +
    btn('home', '', 'home', '', '', 'Return to the home person') +
    btn('fit', '', 'expand', '', '', 'Fit everyone in view') +
    '</div><div class="counter">' +
    graph.pos.size +
    ' of ' +
    state.D.people.length +
    ' people</div><div class="float compact">' +
    btn('zoomOut', '', 'minus', '', '', 'Zoom out') +
    '<button id="percent" data-act="resetZoom" title="Reset zoom">100%</button>' +
    btn('zoomIn', '', 'plus', '', '', 'Zoom in') +
    '</div>';
  if (reframe) {
    fit();
    if (z < 0.55) moveTo(state.focus, innerWidth < 660 ? 0.76 : 0.84);
  } else transform();
  paint();
}
let lastLayout = '',
  overviewPath = '',
  frame = 0;
export const mounted = new Map<string, { el: HTMLElement; record: GedNode }>();
export function requestPaint() {
  if (!frame) frame = requestAnimationFrame(paint);
}
export function overview() {
  return graph && graph.pos.size > 250 && z < 0.24;
}
export function paint() {
  cancelAnimationFrame(frame);
  frame = 0;
  if (!graph || state.view !== 'tree') return;
  const paper = $('paper');
  const old = paper.querySelector('.overview');
  if (overview()) {
    if (old) return;
    for (const item of mounted.values()) item.el.remove();
    mounted.clear();
    const { l, t, r, b } = graph.bounds;
    if (!overviewPath)
      overviewPath = Array.from(
        graph.pos.values(),
        (p) => 'M' + (p.x - CW / 2) + ' ' + (p.y - CH / 2) + 'h' + CW + 'v' + CH + 'h-' + CW + 'Z',
      ).join('');
    paper.insertAdjacentHTML(
      'beforeend',
      '<svg class="overview" aria-hidden="true" style="left:' +
        l +
        'px;top:' +
        t +
        'px" width="' +
        (r - l) +
        '" height="' +
        (b - t) +
        '" viewBox="' +
        [l, t, r - l, b - t].join(' ') +
        '"><path d="' +
        overviewPath +
        '"/></svg>',
    );
    return;
  }
  old?.remove();
  const { w, h } = dims();
  const left = -tx / z - CW * 1.5,
    right = (w - tx) / z + CW * 1.5,
    top = -ty / z - CH * 2,
    bottom = (h - ty) / z + CH * 2;
  const added: string[] = [];
  const ids: string[] = [];
  for (const [id, point] of graph.pos) {
    const visible = point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
    const prev = mounted.get(id);
    if (prev && (!visible || prev.record !== rec(id))) {
      prev.el.remove();
      mounted.delete(id);
    }
    if (!visible) continue;
    if (mounted.has(id)) {
      prev!.el.classList.toggle('selected', id === state.selected);
      continue;
    }
    ids.push(id);
    added.push(selectedCard(rec(id)));
  }
  if (added.length) {
    const template = document.createElement('template');
    template.innerHTML = added.join('');
    const nodes = template.content.children;
    ids.forEach((id, i) => mounted.set(id, { el: nodes[i] as HTMLElement, record: rec(id) }));
    paper.appendChild(template.content);
  }
}
export function selectOnMap(id: string, oldWidth: number) {
  tx += (dims().w - oldWidth) / 2;
  transform();
  if (z < 0.3) moveTo(id, 0.86);
  paint();
}
let drag: { x: number; y: number; tx: number; ty: number } | null = null;
let moved = false;
const points = new Map<number, [number, number]>();
let pinch = 0;
export function bindMap(gotoPerson: (id: string) => void, pick: (id: string) => void) {
  const canvas = $('canvas');
  canvas.onwheel = (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoom(Math.exp(-Math.max(-200, Math.min(200, e.deltaY)) * 0.002), e.clientX - r.left, e.clientY - r.top);
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    points.set(e.pointerId, [e.clientX, e.clientY]);
    moved = false;
    if (points.size === 1) {
      drag = { x: e.clientX, y: e.clientY, tx, ty };
      pinch = 0;
    } else drag = null;
  };
  canvas.onpointermove = (e) => {
    if (!points.has(e.pointerId)) return;
    points.set(e.pointerId, [e.clientX, e.clientY]);
    if (points.size === 2) {
      const [a, b] = [...points.values()],
        dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const r = canvas.getBoundingClientRect();
      if (pinch && dist) zoom(dist / pinch, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
      pinch = dist;
      moved = true;
    } else if (drag) {
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      if (!moved && Math.hypot(x, y) < 5) return;
      moved = true;
      canvas.setPointerCapture(e.pointerId);
      tx = drag.tx + x;
      ty = drag.ty + y;
      transform();
    }
  };
  function endPointer(e: PointerEvent) {
    points.delete(e.pointerId);
    drag = null;
    pinch = 0;
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('dblclick', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.card');
    if (el && !moved) gotoPerson(el.dataset.id!);
  });
  canvas.addEventListener('click', (e) => {
    if (moved || !graph || !overview()) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - tx) / z,
      y = (e.clientY - rect.top - ty) / z;
    let best = '',
      distance = Infinity;
    for (const [id, p] of graph.pos) {
      const score = Math.hypot((x - p.x) / CW, (y - p.y) / CH);
      if (score < distance) {
        distance = score;
        best = id;
      }
    }
    if (best) {
      pick(best);
      moveTo(best, 0.84);
    }
  });
}
export function dragged() {
  return moved;
}
export function resetZoom() {
  zoom(1 / z);
}
export function pan(x: number, y: number) {
  tx += x;
  ty += y;
  transform();
}
