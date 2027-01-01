import { useRef, useState, type PointerEvent } from 'react'
import { call, errorText } from '@/services/ipc'
import { toast, useApp } from '@/stores/app'
import type { Widget } from '@/types'
import { snapMove, snapResize, type Guide } from './geometry'
import { registry } from './registry'

interface Opts { bounds: { w: number; h: number }; /** screen pixels per widget pixel */ scale: number; peers: Widget[]; onActive?: (on: boolean) => void; onSelect?: (id: string) => void }

/** Moving and resizing, shared by the real desktop and the editor's miniature of it. */
export function useWidgetDrag({ bounds, scale, peers, onActive, onSelect }: Opts) {
  const [live, setLive] = useState<Widget | null>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  const s = useRef<{ w: Widget; px: number; py: number; mode: 'move' | 'size'; on: boolean; last: Widget } | null>(null)

  const start = (w: Widget, mode: 'move' | 'size') => (e: PointerEvent) => {
    onSelect?.(w.id)
    const set = useApp.getState().settings.widgets
    if (e.button !== 0 || w.locked || set.locked) return
    if (mode === 'move' && (e.target as HTMLElement).closest('button,input,textarea,a,[data-nodrag]')) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    s.current = { w, px: e.clientX, py: e.clientY, mode, on: false, last: w }
  }
  const move = (e: PointerEvent) => {
    const d = s.current
    if (!d) return
    const dx = (e.clientX - d.px) / scale, dy = (e.clientY - d.py) / scale
    if (!d.on) { if (Math.hypot(dx, dy) * scale < 4) return; d.on = true; onActive?.(true) }
    const c = useApp.getState().settings.widgets
    const o = { enabled: c.snap && !e.altKey, grid: c.grid, distance: c.snap_distance }
    if (d.mode === 'move') {
      const r = snapMove({ ...d.w, x: d.w.x + dx, y: d.w.y + dy }, peers.filter(p => p.id !== d.w.id), bounds, o)
      d.last = { ...d.w, x: r.box.x, y: r.box.y }
      setGuides(r.guides)
    } else {
      const [w, h] = registry[d.w.kind].min
      const r = snapResize({ ...d.w, w: d.w.w + dx, h: d.w.h + dy }, { w, h }, bounds, o)
      d.last = { ...d.w, w: r.w, h: r.h }
    }
    setLive(d.last)
  }
  const end = async () => {
    const d = s.current
    s.current = null
    if (!d?.on) return
    setGuides([])
    try {
      const saved = await call('widget_update', { widget: d.last })
      // Show the saved position at once instead of waiting for the broadcast.
      useApp.setState(st => ({ widgets: st.widgets.map(w => (w.id === saved.id ? saved : w)) }))
    } catch (e) { toast(errorText(e), true) }
    setLive(null)
    onActive?.(false)
  }
  return { live, guides, start, handlers: { onPointerMove: move, onPointerUp: end, onPointerCancel: end } }
}
