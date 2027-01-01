import { Lock, Pencil, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { call } from '@/services/ipc'
import { useApp } from '@/stores/app'
import { useResolved } from '@/features/wallpaper/WallpaperView'
import type { Widget } from '@/types'
import { useGlass } from './useGlass'
import { useWidgetDrag } from './useDrag'
import { WidgetCard } from './WidgetCard'
import { Guides, ResizeHandle } from './handles'

/** Widgets for a monitor; ones whose monitor is missing fall back to the primary. */
export function widgetsOn(all: Widget[], id: string, monitors: { id: string; primary: boolean }[]) {
  const me = monitors.find(m => m.id === id)
  return all.filter(w => w.monitor === id || (me?.primary && !monitors.some(m => m.id === w.monitor))).sort((a, b) => a.z - b.z)
}

/** The real desktop: one transparent window per monitor, shaped to its widgets. */
export function SurfaceView({ monitor }: { monitor: string }) {
  const { widgets, monitors, settings } = useApp()
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight })
  const [active, setActive] = useState(false)
  const mine = widgetsOn(widgets, monitor, monitors)
  const glass = useGlass(useResolved(monitor), size.w, size.h)
  const drag = useWidgetDrag({ bounds: size, scale: 1, peers: mine, onActive: setActive })

  useEffect(() => { const f = () => setSize({ w: innerWidth, h: innerHeight }); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  // While dragging the whole window is solid; otherwise only the widgets are, so clicks elsewhere reach the desktop.
  const shape = mine.map(w => [w.x, w.y, w.w, w.h].map(Math.round).join()).join('|')
  useEffect(() => { call('region_set', { rects: active ? null : mine.map(w => ({ x: w.x - 16, y: w.y - 14, w: w.w + 32, h: w.h + 40 })) }).catch(() => {}) }, [shape, active, size.w, size.h])

  const locked = settings.widgets.locked
  return (
    <div className="fixed inset-0 overflow-hidden" {...drag.handlers} onContextMenu={e => e.preventDefault()}>
      {mine.map(saved => {
        const w = drag.live?.id === saved.id ? drag.live : saved
        const free = !locked && !w.locked
        return (
          <div key={w.id} className="w-enter group absolute" style={{ left: w.x, top: w.y, width: w.w, height: w.h }} onPointerDown={drag.start(saved, 'move')}>
            <WidgetCard widget={w} glass={glass} />
            {free && <>
              <div data-nodrag className="absolute -top-3 right-2 flex gap-0.5 rounded-lg p-0.5 opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100" style={{ background: 'var(--panel)', color: 'var(--text)' }}>
                {([['Edit', Pencil, () => call('open_main', { page: `desktop:${w.id}` })], ['Lock', Lock, () => call('widget_update', { widget: { ...saved, locked: true } })], ['Remove', X, () => call('widget_remove', { id: w.id })]] as const).map(([label, Icon, go]) =>
                  <button key={label} aria-label={`${label} widget`} title={label} onClick={() => void go()} className="grid size-6 place-items-center rounded-md hover:bg-fill2"><Icon size={13} /></button>)}
              </div>
              <ResizeHandle onPointerDown={drag.start(saved, 'size')} />
            </>}
          </div>
        )
      })}
      <Guides guides={drag.guides} />
    </div>
  )
}
