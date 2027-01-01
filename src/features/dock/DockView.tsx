import { getCurrentWebview } from '@tauri-apps/api/webview'
import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { call, errorText } from '@/services/ipc'
import { useApp } from '@/stores/app'
import { usePoll } from '@/hooks/useLive'
import { DockBar } from './DockBar'

const EDGE = { bottom: 'items-end justify-center', top: 'items-start justify-center', left: 'items-center justify-start', right: 'items-center justify-end' } as const

export function DockView() {
  const { dock, settings: { dock: cfg }, theme } = useApp()
  const [hover, setHover] = useState(false)
  const [drop, setDrop] = useState(false)
  const [note, setNote] = useState('')
  const bar = useRef<HTMLDivElement>(null)
  const side = cfg.position === 'left' || cfg.position === 'right'
  const open = !cfg.auto_hide || hover || drop || !!note
  const { data: running } = usePoll(() => (cfg.show_running ? call('dock_running') : Promise.resolve([])), cfg.show_running ? 3 : 0, [cfg.show_running, dock])

  // Closed: a thin strip at the edge. At rest: the bar. Hovered: room for magnified icons and labels.
  useEffect(() => {
    const send = () => {
      const r = bar.current?.getBoundingClientRect()
      if (!r) return
      const W = innerWidth, H = innerHeight
      const long = { x: side ? 0 : r.left - 80, y: side ? r.top - 80 : 0, w: side ? W : r.width + 160, h: side ? r.height + 160 : H }
      const strip = { bottom: { x: long.x, y: H - 3, w: long.w, h: 3 }, top: { x: long.x, y: 0, w: long.w, h: 3 }, left: { x: 0, y: long.y, w: 3, h: long.h }, right: { x: W - 3, y: long.y, w: 3, h: long.h } }[cfg.position as 'bottom']
      call('region_set', { rects: [!open ? strip : hover || drop || note ? long : { x: r.left - 2, y: r.top - 2, w: r.width + 4, h: r.height + 4 }] }).catch(() => {})
    }
    // Let the slide-out finish before shrinking the window shape around it.
    const t = setTimeout(send, hover || drop ? 0 : 260)
    addEventListener('resize', send)
    return () => { clearTimeout(t); removeEventListener('resize', send) }
  }, [open, hover, drop, note, dock.length, JSON.stringify(cfg)])

  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 3500); return () => clearTimeout(t) } }, [note])
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent(({ payload: p }) => {
      if (p.type === 'enter' || p.type === 'over') return setDrop(true)
      setDrop(false)
      if (p.type === 'drop') p.paths.forEach(path => call('dock_add_path', { path }).catch(e => setNote(errorText(e))))
    })
    return () => { un.then(f => f()) }
  }, [])

  const away = cfg.icon_size + cfg.margin + 30
  const hidden = { bottom: { y: away }, top: { y: -away }, left: { x: -away }, right: { x: away } }[cfg.position as 'bottom'] as { x?: number; y?: number }
  return (
    <div className={`fixed inset-0 flex ${EDGE[cfg.position as 'bottom']}`} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} style={{ padding: cfg.margin }}>
      <motion.div animate={open ? { x: 0, y: 0 } : { x: 0, y: 0, ...hidden }} transition={{ type: 'spring', stiffness: 400, damping: 38 }}>
        <div ref={bar} style={drop ? { outline: '2px solid var(--w-accent)', outlineOffset: 4, borderRadius: cfg.radius } : undefined}>
          {dock.length ? <DockBar items={dock} cfg={cfg} theme={theme} running={running ?? []} onLaunch={(i, newWindow) => call('dock_launch', { id: i.id, newWindow }).catch(e => setNote(errorText(e)))} />
            : <button onClick={() => call('open_main', { page: 'dock' })} className="rounded-2xl px-5 py-3 text-sm shadow-lg" style={{ background: 'var(--panel)', color: 'var(--text)' }}>Drop apps here, or open Tessera to add them</button>}
        </div>
        {note && <p className="absolute bottom-full left-1/2 mb-3 -translate-x-1/2 rounded-lg px-3 py-2 text-sm whitespace-nowrap shadow-lg" style={{ background: 'var(--panel)', color: 'var(--text)' }}>{note}</p>}
      </motion.div>
    </div>
  )
}
