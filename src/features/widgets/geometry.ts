export interface Box { x: number; y: number; w: number; h: number }
export interface Guide { axis: 'x' | 'y'; at: number }
export interface SnapOptions { enabled: boolean; grid: number; distance: number }

const MARGIN = 24

/** Snaps a moving box to screen edges, margins, centres and other widgets, then to the grid. */
export function snapMove(box: Box, others: Box[], bounds: { w: number; h: number }, o: SnapOptions): { box: Box; guides: Guide[] } {
  const x = clamp(box.x, 40 - box.w, bounds.w - 40)
  const y = clamp(box.y, 0, bounds.h - 40)
  if (!o.enabled) return { box: { ...box, x, y }, guides: [] }
  const guides: Guide[] = []
  const axis = (pos: number, size: number, full: number, name: 'x' | 'y') => {
    const edges = [0, MARGIN, full / 2, full - MARGIN, full, ...others.flatMap(b => (name === 'x' ? [b.x, b.x + b.w / 2, b.x + b.w, b.x + b.w + 12, b.x - 12] : [b.y, b.y + b.h / 2, b.y + b.h, b.y + b.h + 12, b.y - 12]))]
    let best = { d: o.distance + 0.001, pos: NaN, at: 0 }
    for (const e of edges) for (const a of [0, size / 2, size]) { const d = Math.abs(pos + a - e); if (d < best.d) best = { d, pos: e - a, at: e } }
    if (!Number.isNaN(best.pos)) { guides.push({ axis: name, at: best.at }); return Math.round(best.pos) }
    return Math.round(pos / o.grid) * o.grid
  }
  return { box: { ...box, x: axis(x, box.w, bounds.w, 'x'), y: axis(y, box.h, bounds.h, 'y') }, guides }
}

export function snapResize(box: Box, min: { w: number; h: number }, bounds: { w: number; h: number }, o: SnapOptions): Box {
  const g = (v: number) => (o.enabled ? Math.round(v / o.grid) * o.grid : Math.round(v))
  return { ...box, w: clamp(g(box.w), min.w, Math.max(min.w, bounds.w - box.x)), h: clamp(g(box.h), min.h, Math.max(min.h, bounds.h - box.y)) }
}
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
