import type { Element, ImageFx } from '@/types/creative'

export const noFx: ImageFx = { brightness: 100, contrast: 100, saturate: 100, blur: 0, flip: false }
export const filterOf = (f: ImageFx) => `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) blur(${f.blur}px)`

/** Smooth path through freehand points, relative to the element's box. */
export function smooth(p: [number, number][]) {
  if (p.length < 2) return p.length ? `M${p[0]}l.01 0` : ''
  let d = `M${p[0]}`
  for (let i = 1; i < p.length - 1; i++) d += `Q${p[i]} ${(p[i][0] + p[i + 1][0]) / 2},${(p[i][1] + p[i + 1][1]) / 2}`
  return d + `L${p.at(-1)}`
}
/** Drops points that are too close together to matter. */
export function thin(p: [number, number][], min = 2) { const out = [p[0]]; for (const q of p.slice(1)) { const l = out.at(-1)!; if (Math.hypot(q[0] - l[0], q[1] - l[1]) >= min) out.push(q) } return out }

export function pathElement(raw: [number, number][], stroke: string, width: number): Element {
  const pts = thin(raw), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys)
  return { id: crypto.randomUUID(), type: 'path', x, y, w: Math.max(1, Math.max(...xs) - x), h: Math.max(1, Math.max(...ys) - y), rot: 0, opacity: 1, stroke, width, points: pts.map(p => [+(p[0] - x).toFixed(1), +(p[1] - y).toFixed(1)]) }
}

/** Lays images out in columns of equal width, the usual mood-board arrangement. */
export function arrange(els: Element[], W: number, gap = 24, cols = 4): { els: Element[]; height: number } {
  const imgs = els.filter(e => e.type === 'image')
  if (!imgs.length) return { els, height: 0 }
  const n = Math.min(cols, imgs.length), cw = (W - gap * (n + 1)) / n, y = Array(n).fill(gap) as number[]
  const pos = new Map<string, Partial<Element>>()
  for (const e of imgs) { const c = y.indexOf(Math.min(...y)), h = (e.h / e.w) * cw; pos.set(e.id, { x: gap + c * (cw + gap), y: y[c], w: cw, h, rot: 0 }); y[c] += h + gap }
  return { els: els.map(e => (pos.has(e.id) ? ({ ...e, ...pos.get(e.id) } as Element) : e)), height: Math.max(...y) }
}

/** The five most distinct common colours in an image. */
export function extract(data: Uint8ClampedArray, n = 5): string[] {
  const m = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 128) continue; const k = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4); const e = m.get(k) ?? [0, 0, 0, 0]; e[0] += data[i]; e[1] += data[i + 1]; e[2] += data[i + 2]; e[3]++; m.set(k, e) }
  const all = [...m.values()].sort((a, b) => b[3] - a[3]).map(e => [e[0] / e[3], e[1] / e[3], e[2] / e[3]])
  const out: number[][] = []
  for (let gap = 90; gap > 0 && out.length < n; gap -= 20) for (const c of all) { if (out.length >= n) break; if (out.every(o => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > gap)) out.push(c) }
  return out.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''))
}

export interface History<T> { past: T[]; now: T; next: T[] }
export const push = <T,>(h: History<T>, now: T): History<T> => ({ past: [...h.past.slice(-79), h.now], now, next: [] })
export const undo = <T,>(h: History<T>): History<T> => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, next: [h.now, ...h.next] } : h)
export const redo = <T,>(h: History<T>): History<T> => (h.next.length ? { past: [...h.past, h.now], now: h.next[0], next: h.next.slice(1) } : h)
