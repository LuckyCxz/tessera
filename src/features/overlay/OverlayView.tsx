import { AnimatePresence, motion } from 'framer-motion'
import { AlarmClock, BatteryCharging, BatteryMedium, Bell, BellOff, Check, ClipboardList, Music, SlidersHorizontal, Sun, Wifi, WifiOff, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { call, errorText, useEvent } from '@/services/ipc'
import { useDocs, useNow, usePoll } from '@/hooks/useLive'
import { patch, useApp } from '@/stores/app'
import { alpha, luminance, readable } from '@/styles/theme'
import { Art, Controls, Seek, VolumeBar } from '@/features/media/MediaView'
import { NoticeIcon } from './NoticeIcon'
import { appName, clock, positionAt, useMedia } from '@/features/media/useMedia'
import type { MediaInfo, Notice, Settings } from '@/types'

const KEEP = 30
const EAR = 12
/** Soft enough to follow with the eye, without bouncing. */
const spring = { type: 'spring', stiffness: 190, damping: 27 } as const
/** How long that spring takes to come to rest, in milliseconds. */
const SETTLE = 900

const TABS = {
  music: { label: 'Music', icon: Music, on: (s: Settings) => s.overlay.tab_music },
  notices: { label: 'Notifications', icon: Bell, on: (s: Settings) => s.overlay.tab_notices },
  reminders: { label: 'Reminders', icon: AlarmClock, on: (s: Settings) => s.overlay.tab_reminders },
  clipboard: { label: 'Clipboard', icon: ClipboardList, on: (s: Settings) => s.overlay.tab_clipboard && s.modules.clipboard },
  controls: { label: 'Quick controls', icon: SlidersHorizontal, on: (s: Settings) => s.overlay.tab_controls },
}
export type Tab = keyof typeof TABS
export const tabsFor = (s: Settings) => (Object.keys(TABS) as Tab[]).filter(t => TABS[t].on(s))

/** The tab to open on: something unread first, then what is playing, then the last one used. */
export function startTab(tabs: Tab[], unread: number, playing: boolean, last: Tab | null): Tab | undefined {
  if (unread && tabs.includes('notices')) return 'notices'
  if (last && tabs.includes(last)) return last
  if (playing && tabs.includes('music')) return 'music'
  return tabs.find(t => t !== 'music') ?? tabs[0]
}

/** Dark or light, whichever reads best on `c`. */
const on = (c: string) => (luminance(c) > 0.2 ? '#10121a' : '#ffffff')

export function ago(at: number, now: number) {
  const min = Math.floor((now - at) / 60000)
  return min < 1 ? 'now' : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`
}

/** The notch at the top of the screen. At rest it shows status; hovering opens its tabs and messages pop out of it. */
export function OverlayView() {
  const { settings, theme } = useApp()
  const o = settings.overlay
  const m = useMedia()
  const [queue, setQueue] = useState<Notice[]>([])
  const [list, setList] = useState<Notice[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const [held, setHeld] = useState(false)
  const [tab, setTab] = useState<Tab>()
  const [last, setLast] = useState<Tab | null>(null)
  const [err, setErr] = useState('')
  const leave = useRef(0)
  const notice = queue[0]
  const tabs = tabsFor(settings)
  const shown = tab && tabs.includes(tab) ? tab : tabs[0]

  useEffect(() => { call('notices_get').then(setList, () => {}) }, [o.windows_notifications])
  useEvent('notice', n => {
    const add = (l: Notice[]) => (l.some(x => x.id === n.id) ? l : [n, ...l].slice(0, KEEP))
    setList(add)
    if (!(open && shown === 'notices')) setUnread(u => Math.min(u + 1, KEEP))
    if (!o.quiet) setQueue(q => (q.some(x => x.id === n.id) ? q : n.category === 'calls' ? [n, ...q] : [...q, n].slice(-20)))
  })
  useEffect(() => {
    if (!notice || held) return
    const t = setTimeout(() => setQueue(q => q.slice(1)), (notice.category === 'calls' ? Math.max(20, o.duration) : o.duration) * 1000)
    return () => clearTimeout(t)
  }, [notice?.id, held, o.duration])
  useEffect(() => { if (open && shown === 'notices') setUnread(0) }, [open, shown])
  useEffect(() => { if (err) { const t = setTimeout(() => setErr(''), 5000); return () => clearTimeout(t) } }, [err])
  useEffect(() => () => clearTimeout(leave.current), [])

  const enter = () => {
    clearTimeout(leave.current)
    setHeld(true)
    // While a message is out, hovering only keeps it there.
    if (!open && !notice && tabs.length) { setTab(startTab(tabs, unread, m.available, last)); setOpen(true) }
  }
  const exit = () => { clearTimeout(leave.current); leave.current = window.setTimeout(() => { setHeld(false); setOpen(false) }, 320) }
  const close = () => { clearTimeout(leave.current); setHeld(false); setOpen(false) }
  const dismiss = (id: string) => { setQueue(q => q.filter(n => n.id !== id)); setUnread(u => Math.max(0, u - 1)); close() }
  const go = (n: Notice) => call('notice_open', { id: n.id }).then(() => dismiss(n.id), e => setErr(errorText(e)))

  const bg = o.background || (theme.light ? '#14161f' : theme.colors.base)
  const ink = luminance(bg) > 0.35 ? '#14161d' : '#f4f5fa'
  // The theme's accent, nudged if it would disappear against the notch.
  const accent = readable(theme.colors.accent, bg, 4.5)
  const mode = notice ? `notice-${notice.id}` : open ? 'open' : 'rest'
  const notch = o.shape === 'notch'
  const fill = alpha(bg, o.opacity)
  return (
    <Shell settings={settings} fill={fill} ink={ink} notch={notch} big={mode !== 'rest'} onEnter={enter} onLeave={exit}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={mode} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.14 } }} transition={{ duration: 0.3, delay: 0.07, ease: 'easeOut' }}>
          {notice ? <Popup n={notice} more={queue.length - 1} err={err} accent={accent} onOpen={() => go(notice)} onDismiss={() => dismiss(notice.id)} />
            : open ? (
              <div className="w-[26rem] p-3">
                <div role="tablist" aria-label="Notch" className="mb-2 flex items-center gap-1">
                  {tabs.map(t => { const I = TABS[t].icon; return (
                    <button key={t} role="tab" aria-selected={t === shown} aria-label={TABS[t].label} title={TABS[t].label} onClick={() => { setTab(t); setLast(t) }} className={`relative grid h-8 w-10 place-items-center rounded-full transition ${t === shown ? 'bg-current/15' : 'opacity-60 hover:opacity-100'}`}>
                      <I size={16} />{t === 'notices' && unread > 0 && t !== shown && <i className="absolute top-1 right-2 size-2 rounded-full" style={{ background: accent }} />}
                    </button>) })}
                  <span className="ml-auto pr-2 font-semibold"><Time /></span>
                </div>
                <motion.div key={shown} role="tabpanel" aria-label={TABS[shown].label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="max-h-[14rem] overflow-y-auto">
                  {shown === 'music' && <MusicTab m={m} onError={setErr} />}
                  {shown === 'notices' && <NoticesTab accent={accent} list={list} quiet={o.quiet} onOpen={go} onClear={() => call('notices_clear').then(() => { setList([]); setUnread(0) }, e => setErr(errorText(e)))} onQuiet={() => { if (!o.quiet) setQueue([]); patch({ overlay: { quiet: !o.quiet } }) }} />}
                  {shown === 'reminders' && <RemindersTab />}
                  {shown === 'clipboard' && <ClipboardTab onError={setErr} />}
                  {shown === 'controls' && <ControlsTab onError={setErr} />}
                </motion.div>
                {err && <p role="alert" className="px-1 pt-2 text-xs">{err}</p>}
              </div>
            ) : <Rest m={m} unread={unread} accent={accent} />}
        </motion.div>
      </AnimatePresence>
    </Shell>
  )
}

/** Draws the shape, sizes it to its content and tells Windows which part is solid. */
function Shell({ settings: { overlay: o }, fill, ink, notch, big, onEnter, onLeave, children }: { settings: Settings; fill: string; ink: string; notch: boolean; big: boolean; onEnter: () => void; onLeave: () => void; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const solid = useRef({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    // The window starts one pixel large, so do not wait for it to draw before reporting a size.
    const r = el.getBoundingClientRect()
    if (r.width) setSize({ w: r.width / o.size, h: r.height / o.size })
    const ro = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; if (w && h) setSize(s => (s && s.w === w && s.h === h ? s : { w, h })) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!size) return
    const k = o.size, ear = notch ? EAR : 0, top = notch ? 0 : o.margin
    const send = (w: number, h: number) => {
      const full = (w + ear * 2) * k
      const x = { left: 12, right: innerWidth - 12 - full }[o.position] ?? (innerWidth - full) / 2
      call('region_set', { rects: [{ x: x - 1, y: 0, w: full + 2, h: top + h * k + 2 }] }).catch(() => {})
    }
    const now = () => send(size.w, size.h)
    // Cover both sizes until the spring has settled, so nothing is cut off on the way.
    send(Math.max(size.w, solid.current.w) + 12, Math.max(size.h, solid.current.h) + 12)
    solid.current = size
    const t = setTimeout(now, SETTLE)
    addEventListener('resize', now)
    return () => { clearTimeout(t); removeEventListener('resize', now) }
  }, [size, o.size, o.position, o.margin, notch])
  const r = big ? o.radius : Math.min(o.radius, 18)
  const ear = (side: 'left' | 'right') => <i aria-hidden className="size-3 shrink-0" style={{ background: `radial-gradient(circle at ${side === 'left' ? '0 100%' : '100% 100%'}, transparent ${EAR - 0.5}px, ${fill} ${EAR}px)` }} />
  return (
    <div className="fixed inset-0 flex" style={{ paddingTop: notch ? 0 : o.margin, justifyContent: { left: 'flex-start', right: 'flex-end' }[o.position] ?? 'center', paddingInline: 12 }}>
      <div className="flex h-max items-start" style={{ zoom: o.size }} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        {notch && ear('left')}
        <motion.div initial={false} animate={{ ...(size && { width: size.w, height: size.h }), borderRadius: notch ? `0px 0px ${r}px ${r}px` : `${r}px ${r}px ${r}px ${r}px` }} transition={spring} className="relative overflow-hidden text-sm" style={{ background: fill, color: ink }}>
          <div ref={inner} className="w-max">{children}</div>
        </motion.div>
        {notch && ear('right')}
      </div>
    </div>
  )
}

function Time() {
  const now = useNow(10)
  const h24 = useApp(s => s.settings.general.clock_24h)
  return <span className="tnum">{now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !h24 })}</span>
}

function Rest({ m, unread, accent }: { m: MediaInfo; unread: number; accent: string }) {
  const o = useApp(s => s.settings.overlay)
  const need = o.show_network || o.show_battery || o.show_system
  const { data: s } = usePoll(() => (need ? call('system_stats') : Promise.resolve(undefined)), need ? (o.show_system ? 3 : 15) : 0, [need])
  const media = o.show_media && m.available
  return (
    <div className="flex h-8 items-center gap-3.5 px-4 whitespace-nowrap">
      {media && <span className="flex max-w-52 items-center gap-2">{m.artwork ? <img src={m.artwork} alt="" className="size-5 rounded object-cover" /> : <Music size={14} />}<span className="truncate">{m.title}</span></span>}
      {o.message && <span className="max-w-60 truncate">{o.message}</span>}
      {o.show_clock && <span className="font-semibold"><Time /></span>}
      {o.show_system && s && <span className="opacity-80 tnum">CPU {Math.round(s.cpu)}%, RAM {Math.round((s.mem_used / s.mem_total) * 100)}%</span>}
      {o.show_network && s?.connection && (s.connection.online ? <Wifi size={15} aria-label="Online" /> : <WifiOff size={15} aria-label="Offline" />)}
      {o.show_battery && s?.battery && <span className="flex items-center gap-1 tnum">{s.battery.charging ? <BatteryCharging size={16} /> : <BatteryMedium size={16} />}{s.battery.percent}%</span>}
      {unread > 0 && <span aria-label={`${unread} unread`} className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[11px] font-bold tnum" style={{ background: accent, color: on(accent) }}>{unread}</span>}
      {!media && !o.message && !o.show_clock && !need && !unread && <Bell size={15} />}
    </div>
  )
}

function Popup({ n, more, err, accent, onOpen, onDismiss }: { n: Notice; more: number; err: string; accent: string; onOpen: () => void; onDismiss: () => void }) {
  const fill = n.category === 'calls' ? '#3fbf78' : accent
  const text = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-full " style={{ background: fill, color: on(fill) }}><NoticeIcon n={n} size={20} /></span>
      <span className="block min-w-0 flex-1"><span className="block truncate text-xs opacity-65">{n.app}{more > 0 && `, ${more} more`}</span><span className="block truncate font-semibold">{n.title}</span>{n.body && <span className="line-clamp-3 break-words opacity-80">{n.body}</span>}</span>
    </>
  )
  const row = 'flex min-w-0 flex-1 items-start gap-3 rounded-2xl p-2 text-left'
  return (
    <div className="w-[24rem] p-2">
      <div className="flex items-start">
        {n.can_open ? <button title={`Open in ${n.app}`} className={`${row} transition-colors hover:bg-current/10`} onClick={onOpen}>{text}</button> : <div className={row}>{text}</div>}
        <button aria-label="Dismiss" className="m-1 grid size-7 shrink-0 place-items-center rounded-full opacity-60 hover:bg-current/15 hover:opacity-100" onClick={onDismiss}><X size={15} /></button>
      </div>
      {err && <p role="alert" className="px-2 pb-1 text-xs">{err}</p>}
    </div>
  )
}

const Quiet = ({ children }: { children: string }) => <p className="px-4 py-8 text-center opacity-65">{children}</p>
const pill = 'rounded-full px-3 py-1 text-xs transition-colors hover:bg-current/15'

function MusicTab({ m, onError }: { m: MediaInfo; onError: (s: string) => void }) {
  const now = useNow(1)
  const pos = positionAt(m, now.getTime())
  if (!m.available) return <Quiet>Nothing is playing</Quiet>
  return (
    <div className="flex flex-col gap-2 px-1 pb-1">
      <div className="flex items-center gap-3.5">
        <Art m={m} className="size-20 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1"><p className="truncate text-base font-semibold">{m.title}</p><p className="truncate opacity-70">{m.artist || appName(m.app)}</p><div className="-ml-2 flex justify-start"><Controls m={m} onError={onError} /></div></div>
      </div>
      {m.duration_ms > 0 && <div className="flex items-center gap-2.5 text-xs tnum"><span className="opacity-70">{clock(pos)}</span><div className="flex-1"><Seek m={m} pos={pos} onError={onError} /></div><span className="opacity-70">{clock(m.duration_ms)}</span></div>}
      <VolumeBar onError={onError} />
    </div>
  )
}

function NoticesTab({ accent, list, quiet, onOpen, onClear, onQuiet }: { accent: string; list: Notice[]; quiet: boolean; onOpen: (n: Notice) => void; onClear: () => void; onQuiet: () => void }) {
  const on = useApp(s => s.settings.overlay.windows_notifications)
  const now = useNow(30).getTime()
  return (
    <>
      <div className="flex items-center gap-1">
        <button aria-pressed={quiet} title="Messages still collect here, but do not pop up" className={`flex items-center gap-1.5 ${pill} ${quiet ? 'bg-current/15' : ''}`} onClick={onQuiet}><BellOff size={13} />Do not disturb</button>
        {list.length > 0 && <button className={`ml-auto ${pill}`} onClick={onClear}>Clear all</button>}
      </div>
      {!list.length && <Quiet>{on ? 'No new notifications' : 'Only Tessera’s own reminders show here. To see messages from other apps, turn them on in Settings, Notch and notifications.'}</Quiet>}
      <ul className="mt-1">{list.map(n => {
        const row = <><span className="mt-0.5 shrink-0" style={{ color: accent }}><NoticeIcon n={n} size={17} /></span><span className="block min-w-0 flex-1"><span className="flex gap-2"><span className="truncate font-semibold">{n.title}</span><span className="ml-auto shrink-0 text-xs opacity-60 tnum">{ago(n.at, now)}</span></span><span className="line-clamp-2 break-words opacity-75">{n.body || n.app}</span></span></>
        const cls = 'flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left'
        return <li key={n.id}>{n.can_open ? <button title={`Open in ${n.app}`} className={`${cls} transition-colors hover:bg-current/10`} onClick={() => onOpen(n)}>{row}</button> : <div className={cls}>{row}</div>}</li>
      })}</ul>
    </>
  )
}

function RemindersTab() {
  const { items, error } = useDocs('reminders')
  const next = items.filter(r => !r.done).sort((a, b) => a.at - b.at).slice(0, 10)
  return (
    <>
      {error ? <Quiet>{error}</Quiet> : !next.length && <Quiet>No reminders coming up</Quiet>}
      <ul>{next.map(r => <li key={r.id} className="flex gap-3 px-2.5 py-1.5"><span className="min-w-0 flex-1 truncate">{r.title}</span><span className="shrink-0 opacity-65 tnum">{new Date(r.at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span></li>)}</ul>
      <div className="flex justify-end"><button className={pill} onClick={() => call('open_main', { page: 'planner' }).catch(() => {})}>Open planner</button></div>
    </>
  )
}

function ClipboardTab({ onError }: { onError: (s: string) => void }) {
  const { data, error, reload } = usePoll(() => call('clips_list', { query: '' }), 0)
  const [done, setDone] = useState<number>()
  useEvent('clipboard', reload)
  if (error) return <Quiet>{error}</Quiet>
  if (!data?.length) return <Quiet>{data ? 'Nothing copied yet' : 'Loading'}</Quiet>
  return <ul>{data.slice(0, 12).map(c => <li key={c.id}><button title="Copy" className="flex w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-current/10" onClick={() => call('clip_copy', { id: c.id }).then(() => setDone(c.id), e => onError(errorText(e)))}><span className="min-w-0 flex-1 truncate">{c.text}</span>{done === c.id && <Check size={15} aria-label="Copied" />}</button></li>)}</ul>
}

function ControlsTab({ onError }: { onError: (s: string) => void }) {
  const { data: screens } = usePoll(() => call('brightness_get'), 0)
  const run = (p: Promise<unknown>) => p.catch(e => onError(errorText(e)))
  return (
    <div className="flex flex-col gap-3 px-1 py-1">
      <VolumeBar onError={onError} />
      {screens?.map(b => (
        <div key={b.kind + b.index} className="flex items-center gap-2" style={{ ['--accent' as string]: 'currentColor', ['--fill2' as string]: 'color-mix(in srgb, currentColor 20%, transparent)', ['--text' as string]: 'currentColor' }}>
          <Sun size={16} className="shrink-0 opacity-70" />
          <input type="range" aria-label={`Brightness, ${b.name}`} min={0} max={100} defaultValue={b.level} style={{ ['--p' as string]: `${b.level}%` }} onInput={e => e.currentTarget.style.setProperty('--p', `${e.currentTarget.value}%`)} onPointerUp={e => run(call('brightness_set', { kind: b.kind, index: b.index, level: +e.currentTarget.value }))} onKeyUp={e => run(call('brightness_set', { kind: b.kind, index: b.index, level: +e.currentTarget.value }))} />
        </div>
      ))}
      <div className="flex gap-1"><button className={pill} onClick={() => run(call('shell_open', { what: 'quick_settings' }))}>Wi-Fi and Bluetooth</button><button className={`ml-auto ${pill}`} onClick={() => run(call('open_main', { page: null }))}>Open Tessera</button></div>
    </div>
  )
}
