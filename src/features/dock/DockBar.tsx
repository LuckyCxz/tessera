import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'framer-motion'
import { File, Globe } from 'lucide-react'
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { asset } from '@/services/ipc'
import { useApp } from '@/stores/app'
import { alpha, motionOf } from '@/styles/theme'
import type { DockItem, DockSettings, OpenApp, Theme } from '@/types'

/** One thing in the dock: a pinned item, a running app, or both. */
export interface Entry { key: string; name: string; item?: DockItem; icon: string | null; kind: DockItem['kind']; open?: OpenApp }

/** Pinned items first, in the user's order, then apps that are only running. */
export function entries(items: DockItem[], open: OpenApp[], showWindows: boolean): Entry[] {
  const pinned: Entry[] = items.map(i => ({ key: i.id, name: i.name, item: i, icon: i.icon, kind: i.kind, open: open.find(o => o.item === i.id) }))
  const loose: Entry[] = showWindows ? open.filter(o => !o.item).map(o => ({ key: `open:${o.target.toLowerCase()}`, name: o.name, icon: o.icon, kind: o.kind, open: o })) : []
  const gap: Entry[] = pinned.length && loose.length && pinned.at(-1)!.kind !== 'separator' ? [{ key: 'gap', name: '', icon: null, kind: 'separator' }] : []
  return [...pinned, ...gap, ...loose]
}

interface Props { list: Entry[]; cfg: DockSettings; theme: Theme; before?: ReactNode; after?: ReactNode; onClick?: (e: Entry, newWindow: boolean) => void; onMenu?: (e: Entry, at: DOMRect) => void; still?: boolean }

export function ItemIcon({ item, size }: { item: Pick<DockItem, 'icon' | 'kind'>; size: number | string }) {
  if (item.icon) return <img src={asset('icons', item.icon)} draggable={false} alt="" style={{ width: size, height: size, objectFit: 'contain' }} />
  const I = item.kind === 'url' ? Globe : File
  return <span className="grid place-items-center rounded-[24%]" style={{ width: size, height: size, background: 'var(--w-fill)', color: 'var(--w-text)' }}><I style={{ width: '52%', height: '52%' }} strokeWidth={1.5} /></span>
}

/** The dock itself. Used by the floating window and by the preview in the editor. */
export function DockBar({ list, cfg, theme, before, after, onClick, onMenu, still }: Props) {
  const side = cfg.position === 'left' || cfg.position === 'right'
  const pointer = useMotionValue(Infinity)
  const reduce = useApp(s => s.settings.appearance.reduce_motion)
  const bg = cfg.background || theme.colors.surface
  return (
    <div onMouseMove={e => pointer.set(side ? e.clientY : e.clientX)} onMouseLeave={() => pointer.set(Infinity)} className="relative flex"
      style={{ flexDirection: side ? 'column' : 'row', gap: cfg.gap, padding: 8, borderRadius: cfg.radius, alignItems: { bottom: 'flex-end', top: 'flex-start', left: 'flex-start', right: 'flex-end' }[cfg.position] }}>
      <div className="absolute inset-0" style={{ borderRadius: cfg.radius, background: alpha(bg, cfg.opacity), border: cfg.opacity > 0.02 ? `1px solid ${alpha(theme.colors.text, 0.12)}` : 'none', boxShadow: cfg.blur && cfg.opacity > 0.02 ? 'inset 0 1px 0 rgb(255 255 255 / .14), inset 0 -18px 30px -18px rgb(255 255 255 / .09)' : 'none' }} />
      {before}
      {list.map(e => e.kind === 'separator'
        ? <i key={e.key} className="relative self-center rounded" style={{ background: alpha(theme.colors.text, 0.22), ...(side ? { height: 1.5, width: cfg.icon_size * 0.6 } : { width: 1.5, height: cfg.icon_size * 0.6 }) }} />
        : <DockIcon key={e.key} {...{ e, cfg, pointer, side, still, onClick, onMenu }} spring={motionOf(theme, reduce)} />)}
      {after}
    </div>
  )
}

function DockIcon({ e, cfg, pointer, side, onClick, onMenu, still, spring }: { spring: ReturnType<typeof motionOf>; e: Entry; cfg: DockSettings; pointer: MotionValue<number>; side: boolean; still?: boolean } & Pick<Props, 'onClick' | 'onMenu'>) {
  const ref = useRef<HTMLButtonElement>(null)
  const reach = cfg.icon_size * 2.6
  const target = useTransform(pointer, p => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || still || p === Infinity) return cfg.icon_size
    const d = Math.abs(p - (side ? r.top + r.height / 2 : r.left + r.width / 2))
    return cfg.icon_size * (1 + (cfg.magnification - 1) * Math.max(0, Math.cos((Math.min(d, reach) / reach) * (Math.PI / 2))))
  })
  const size = useSpring(target, spring)
  useEffect(() => { size.jump(cfg.icon_size) }, [cfg.icon_size])
  const click = (ev: MouseEvent) => onClick?.(e, ev.shiftKey || ev.button === 1)
  const label = { bottom: 'bottom-full left-1/2 -translate-x-1/2 mb-2', top: 'top-full left-1/2 -translate-x-1/2 mt-2', left: 'left-full top-1/2 -translate-y-1/2 ml-2', right: 'right-full top-1/2 -translate-y-1/2 mr-2' }[cfg.position]
  const dot = { bottom: 'bottom-[-6px] left-1/2 -translate-x-1/2', top: 'top-[-6px] left-1/2 -translate-x-1/2', left: 'left-[-6px] top-1/2 -translate-y-1/2 flex-col', right: 'right-[-6px] top-1/2 -translate-y-1/2 flex-col' }[cfg.position]
  const n = Math.min(3, e.open?.windows.length ?? 0)
  return (
    <motion.button ref={ref} type="button" aria-label={e.name} onClick={click} onAuxClick={ev => ev.button === 1 && click(ev)} onContextMenu={ev => { ev.preventDefault(); onMenu?.(e, ev.currentTarget.getBoundingClientRect()) }} whileTap={{ scale: 0.88 }} style={{ width: size, height: size }} className="group relative shrink-0">
      <ItemIcon item={e} size="100%" />
      {!still && <span className={`pointer-events-none absolute z-10 rounded-lg px-2.5 py-1 text-xs whitespace-nowrap opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100 ${label}`} style={{ background: 'var(--panel)', color: 'var(--text)' }}>{e.name}</span>}
      {cfg.show_running && n > 0 && <span className={`absolute flex gap-[3px] ${dot}`}>{Array.from({ length: n }, (_, i) => <i key={i} className="size-1 rounded-full" style={{ background: 'var(--w-accent)', opacity: e.open!.active ? 1 : 0.55 }} />)}</span>}
    </motion.button>
  )
}
