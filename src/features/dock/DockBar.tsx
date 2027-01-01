import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'framer-motion'
import { File, Globe } from 'lucide-react'
import { useEffect, useRef, type MouseEvent } from 'react'
import { asset } from '@/services/ipc'
import { alpha, motionOf } from '@/styles/theme'
import { useApp } from '@/stores/app'
import type { DockItem, DockSettings, Theme } from '@/types'

interface Props { items: DockItem[]; cfg: DockSettings; theme: Theme; running: string[]; onLaunch?: (i: DockItem, newWindow: boolean) => void; still?: boolean }

export function ItemIcon({ item, size }: { item: DockItem; size: number | string }) {
  if (item.icon) return <img src={asset('icons', item.icon)} draggable={false} alt="" style={{ width: size, height: size, objectFit: 'contain' }} />
  const I = item.kind === 'url' ? Globe : File
  return <span className="grid place-items-center rounded-[24%]" style={{ width: size, height: size, background: 'var(--w-fill)', color: 'var(--w-text)' }}><I style={{ width: '52%', height: '52%' }} strokeWidth={1.5} /></span>
}

/** The dock itself. Used by the floating window and by the preview in the editor. */
export function DockBar({ items, cfg, theme, running, onLaunch, still }: Props) {
  const side = cfg.position === 'left' || cfg.position === 'right'
  const pointer = useMotionValue(Infinity)
  const reduce = useApp(s => s.settings.appearance.reduce_motion)
  const bg = cfg.background || theme.colors.surface
  return (
    <div onMouseMove={e => pointer.set(side ? e.clientY : e.clientX)} onMouseLeave={() => pointer.set(Infinity)} className="relative flex"
      style={{ flexDirection: side ? 'column' : 'row', gap: cfg.gap, padding: 8, borderRadius: cfg.radius, alignItems: { bottom: 'flex-end', top: 'flex-start', left: 'flex-start', right: 'flex-end' }[cfg.position] }}>
      <div className="absolute inset-0" style={{ borderRadius: cfg.radius, background: alpha(bg, cfg.opacity), border: cfg.opacity > 0.02 ? `1px solid ${alpha(theme.colors.text, 0.12)}` : 'none', boxShadow: cfg.blur && cfg.opacity > 0.02 ? 'inset 0 1px 0 rgb(255 255 255 / .14), inset 0 -18px 30px -18px rgb(255 255 255 / .09)' : 'none' }} />
      {items.map(i => i.kind === 'separator'
        ? <i key={i.id} className="relative self-center rounded" style={{ background: alpha(theme.colors.text, 0.22), ...(side ? { height: 1.5, width: cfg.icon_size * 0.6 } : { width: 1.5, height: cfg.icon_size * 0.6 }) }} />
        : <DockIcon key={i.id} {...{ i, cfg, pointer, side, still }} spring={motionOf(theme, reduce)} on={running.includes(i.id)} onLaunch={onLaunch} />)}
    </div>
  )
}

function DockIcon({ i, cfg, pointer, side, on, onLaunch, still, spring }: { spring: ReturnType<typeof motionOf>; i: DockItem; cfg: DockSettings; pointer: MotionValue<number>; side: boolean; on: boolean; onLaunch?: Props['onLaunch']; still?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const reach = cfg.icon_size * 2.6
  // Distance is measured from the layout box, which the transform below never changes.
  const target = useTransform(pointer, p => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || still || p === Infinity) return cfg.icon_size
    const d = Math.abs(p - (side ? r.top + r.height / 2 : r.left + r.width / 2))
    return cfg.icon_size * (1 + (cfg.magnification - 1) * Math.max(0, Math.cos((Math.min(d, reach) / reach) * (Math.PI / 2))))
  })
  const size = useSpring(target, spring)
  useEffect(() => { size.jump(cfg.icon_size) }, [cfg.icon_size])
  const click = (e: MouseEvent) => onLaunch?.(i, e.shiftKey || e.button === 1)
  const label = { bottom: 'bottom-full left-1/2 -translate-x-1/2 mb-2', top: 'top-full left-1/2 -translate-x-1/2 mt-2', left: 'left-full top-1/2 -translate-y-1/2 ml-2', right: 'right-full top-1/2 -translate-y-1/2 mr-2' }[cfg.position]
  const dot = { bottom: 'bottom-[-6px] left-1/2 -translate-x-1/2', top: 'top-[-6px] left-1/2 -translate-x-1/2', left: 'left-[-6px] top-1/2 -translate-y-1/2', right: 'right-[-6px] top-1/2 -translate-y-1/2' }[cfg.position]
  return (
    <motion.button ref={ref} type="button" aria-label={i.name} onClick={click} onAuxClick={e => e.button === 1 && click(e)} whileTap={{ scale: 0.88 }} style={{ width: size, height: size }} className="group relative shrink-0">
      <ItemIcon item={i} size="100%" />
      {!still && <span className={`pointer-events-none absolute z-10 rounded-lg px-2.5 py-1 text-xs whitespace-nowrap opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100 ${label}`} style={{ background: 'var(--panel)', color: 'var(--text)' }}>{i.name}</span>}
      {cfg.show_running && on && <i className={`absolute size-1 rounded-full ${dot}`} style={{ background: 'var(--w-accent)' }} />}
    </motion.button>
  )
}
