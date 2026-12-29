// Списки режимов и видов схемы — отдельно от хранилища настроек,
// чтобы их можно было использовать без браузера (разбор адреса, тесты).

export type ViewMode = 'tree' | 'list' | 'calendar' | 'timeline' | 'sources' | 'media' | 'reports';
export type ChartKind = 'family' | 'ancestors' | 'descendants' | 'butterfly' | 'fan' | 'circle' | 'tree' | 'all' | 'closeFamily' | 'singleTree';
export const DEFAULT_CHART = 'all';
export const CHART_KINDS: ChartKind[] = [DEFAULT_CHART, 'family', 'ancestors', 'descendants', 'butterfly', 'fan', 'circle', 'tree', 'closeFamily', 'singleTree'];
export const VIEW_MODES: ViewMode[] = ['tree', 'list', 'timeline', 'calendar', 'sources','media','reports'];
/** Виды, которые можно повернуть горизонтально */
export const ROTATABLE: ChartKind[] = ['family', 'ancestors', 'descendants', 'all'];
