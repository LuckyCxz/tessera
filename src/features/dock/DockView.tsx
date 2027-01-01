import { getCurrentWebview } from '@tauri-apps/api/webview'
import { motion } from 'framer-motion'
import { Pin, PinOff, Plus, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { call, errorText, useEvent } from '@/services/ipc'
import { useApp } from '@/stores/app'
import { usePoll } from '@/hooks/useLive'
import type { DockItem } from '@/types'
import { DockBar, entries, type Entry } from './DockBar'
import { StartButton, Status, useShell } from './TaskbarParts'

const EDGE = { bottom: 'items-end justify-center', top: 'items-start justify-center', left: 'items-center justify-start', right: 'items-center justify-end' } as const
type Edge = keyof typeof EDGE

export function DockView() {
  const { dock, settings: { dock: cfg, taskbar }, theme } = useApp()
  const edge = cfg.position as Edge
  const side = edge === 'left' || edge === 'right'
  const [hover, setHover] = useState(false)
  const [drop, setDrop] = useState(false)
  const [covered, setCovered] = useState(false)
  const [note, setNote] = useState('')
  const [menu, setMenu] = useState<{ e: Entry; at: DOMRect } | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const leave = useRef(0)
  const fail = (e: unknown) => setNote(errorText(e))
  const go = useShell(fail)
  const { data: open, reload } = usePoll(() => call('dock_open_apps'), 1.5, [dock])
  const list = entries(dock, open ?? [], cfg.show_windows)

  useEffect(() => { call('dock_covered').then(setCovered, () => {}) }, [])
  useEvent('dock-covered', setCovered)
  const busy = hover || drop || !!note || !!menu
  const shown = busy || !(cfg.auto_hide || (cfg.layer === 'dodge' && covered))

  // Closed: a thin strip at the edge. At rest: the bar. In use: room for big icons, labels and menus.
  const shape = `${list.map(e => e.key)}|${JSON.stringify([cfg, taskbar])}`
  useLayoutEffect(() => {
    const send = (resting: boolean) => {
      const r = bar.current?.getBoundingClientRect()
      if (!r) return
      const W = innerWidth, H = innerHeight
      if (resting && shown) {
        // Measured without the slide offset, so the watcher always knows where the bar rests.
        call('dock_bar_set', { bar: { x: r.left, y: r.top, w: r.width, h: r.height } }).catch(() => {})
      }
      const long = { x: side ? 0 : r.left - 100, y: side ? r.top - 100 : 0, w: side ? W : r.width + 200, h: side ? r.height + 200 : H }
      const strip = { bottom: { x: long.x, y: H - 3, w: long.w, h: 3 }, top: { x: long.x, y: 0, w: long.w, h: 3 }, left: { x: 0, y: long.y, w: 3, h: long.h }, right: { x: W - 3, y: long.y, w: 3, h: long.h } }[edge]
      call('region_set', { rects: [!shown ? strip : busy ? long : { x: r.left - 2, y: r.top - 2, w: r.width + 4, h: r.height + 4 }] }).catch(() => {})
    }
    const t = setTimeout(() => send(!busy), busy ? 0 : 280)
    const f = () => send(!busy)
    addEventListener('resize', f)
    return () => { clearTimeout(t); removeEventListener('resize', f) }
  }, [shown, busy, shape])

  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 3500); return () => clearTimeout(t) } }, [note])
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent(({ payload: p }) => {
      if (p.type === 'enter' || p.type === 'over') return setDrop(true)
      setDrop(false)
      if (p.type === 'drop') p.paths.forEach(path => call('dock_add_path', { path }).catch(fail))
    })
    return () => { un.then(f => f()) }
  }, [])

  const click = (e: Entry, fresh: boolean) => {
    setMenu(null)
    const p = fresh || !e.open ? (e.item ? call('dock_launch', { id: e.item.id, newWindow: fresh }) : Promise.resolve(null)) : call('windows_activate', { handles: e.open.windows.map(w => w.handle) })
    p.then(reload, fail)
  }
  const save = (items: DockItem[]) => { setMenu(null); call('dock_set', { items }).catch(fail) }
  const pin = (e: Entry) => save([...dock, { id: crypto.randomUUID(), name: e.name, kind: e.kind, target: e.open!.target, icon: e.icon }])

  const away = cfg.icon_size + cfg.margin + 30
  const hidden = { bottom: { y: away }, top: { y: -away }, left: { x: -away }, right: { x: away } }[edge] as { x?: number; y?: number }
  const panel = { background: 'var(--panel)', color: 'var(--text)' }
  const full = taskbar.hide
  return (
    // A short grace period stops the dock slipping away when the pointer crosses a gap.
    <div className={`fixed inset-0 flex ${EDGE[edge]}`} onMouseEnter={() => { clearTimeout(leave.current); setHover(true) }} onMouseLeave={() => { leave.current = window.setTimeout(() => { setHover(false); setMenu(null) }, 250) }} style={{ padding: cfg.margin }} onPointerDown={e => e.target === e.currentTarget && setMenu(null)}>
      <motion.div animate={shown ? { x: 0, y: 0 } : { x: 0, y: 0, ...hidden }} transition={{ type: 'spring', stiffness: 400, damping: 38 }}>
        <div ref={bar} style={drop ? { outline: '2px solid var(--w-accent)', outlineOffset: 4, borderRadius: cfg.radius } : undefined}>
          {list.length || full ? <DockBar list={list} cfg={cfg} theme={theme} onClick={click} onMenu={(e, at) => setMenu({ e, at })}
            before={full && taskbar.start && <StartButton side={side} go={go} />} after={full && <Status side={side} go={go} />} />
            : <button onClick={() => call('open_main', { page: 'dock' })} className="rounded-2xl px-5 py-3 text-sm shadow-lg" style={panel}>Drop apps here, or open Tessera to add them</button>}
        </div>
        {note && <p className="absolute bottom-full left-1/2 mb-3 -translate-x-1/2 rounded-lg px-3 py-2 text-sm whitespace-nowrap shadow-lg" style={panel}>{note}</p>}
      </motion.div>
      {menu && <Menu {...menu} edge={edge} onPin={() => pin(menu.e)} onUnpin={() => save(dock.filter(i => i.id !== menu.e.item!.id))} onNew={() => click(menu.e, true)}
        onPick={h => { setMenu(null); call('windows_activate', { handles: [h] }).then(reload, fail) }} onClose={h => call('window_close', { handle: h }).then(() => { setMenu(null); setTimeout(reload, 400) }, fail)} />}
    </div>
  )
}

function Menu({ e, at, edge, onPin, onUnpin, onNew, onPick, onClose }: { e: Entry; at: DOMRect; edge: Edge; onPin: () => void; onUnpin: () => void; onNew: () => void; onPick: (h: number) => void; onClose: (h: number) => void }) {
  const W = 250, x = Math.max(8, Math.min(innerWidth - W - 8, at.left + at.width / 2 - W / 2)), y = Math.max(8, Math.min(innerHeight - 190, at.top))
  const place = { bottom: { left: x, bottom: innerHeight - at.top + 10 }, top: { left: x, top: at.bottom + 10 }, left: { left: at.right + 10, top: y }, right: { right: innerWidth - at.left + 10, top: y } }[edge]
  const row = 'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm hover:bg-fill2 [&_svg]:size-4 [&_svg]:shrink-0'
  return (
    <div role="menu" aria-label={e.name} className="fixed z-20 flex max-h-[180px] flex-col overflow-y-auto rounded-xl p-1.5 shadow-lg" style={{ width: edge === 'left' || edge === 'right' ? 200 : W, background: 'var(--panel)', color: 'var(--text)', ...place }}>
      {e.open?.windows.map(w => <div key={w.handle} className="flex items-center"><button role="menuitem" className={`${row} min-w-0 flex-1`} onClick={() => onPick(w.handle)}><span className="truncate">{w.title}</span></button><button aria-label={`Close ${w.title}`} title="Close window" className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-fill2" onClick={() => onClose(w.handle)}><X size={14} /></button></div>)}
      {e.item && <button role="menuitem" className={row} onClick={onNew}><Plus />{e.open ? 'Open another' : 'Open'}</button>}
      {e.item ? <button role="menuitem" className={row} onClick={onUnpin}><PinOff />Remove from dock</button> : <button role="menuitem" className={row} onClick={onPin}><Pin />Keep in dock</button>}
    </div>
  )
}
