import { ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { asset, call } from '@/services/ipc'
import { useDocs, useNow, usePoll } from '@/hooks/useLive'
import { clock } from '@/features/media/useMedia'
import { useSettings } from '@/stores/app'
import { Fit, isoDate } from './time'
import type { WidgetProps } from './registry'

// ── Focus timer ──

interface FocusState { work: number; rest: number; phase?: string; /** when the running part ends, Unix ms */ ends?: number; /** ms left when it was paused */ paused?: number }

/** Worked out from saved times, so the timer survives a restart and agrees everywhere it is shown. */
export function focusAt(o: FocusState, now: number) {
  const phase: 'focus' | 'break' = o.phase === 'break' ? 'break' : 'focus'
  const total = (phase === 'focus' ? o.work : o.rest) * 60_000
  const left = o.ends ? Math.max(0, o.ends - now) : o.paused || total
  return { phase, total, left, running: !!o.ends && left > 0, done: !!o.ends && left <= 0 }
}

export function FocusW({ opt, setOpt }: WidgetProps) {
  // A countdown carries the notification, so it arrives even when the widget is covered.
  const { save, remove } = useDocs('countdowns')
  const [busy, setBusy] = useState(false)
  useNow(opt.ends ? 1 : 60)
  const s = focusAt(opt as never, Date.now())
  const today = isoDate(new Date())
  const rounds: number = opt.day === today ? opt.rounds || 0 : 0
  const once = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); try { if (opt.timer) await remove(opt.timer); await f() } finally { setBusy(false) } }
  const start = (phase: 'focus' | 'break', ms: number, done: number) => once(async () => {
    const ends = Date.now() + ms
    const n = await save({ id: '', name: phase === 'focus' ? 'Focus time is over' : 'Break is over', at: ends, notify: true, fired: false })
    setOpt({ phase, ends, paused: 0, timer: n?.id ?? '', rounds: done, day: today })
  })
  const main = () => s.running ? once(async () => setOpt({ ends: 0, paused: s.left, timer: '' }))
    : !s.done ? start(s.phase, s.left, rounds)
    : s.phase === 'focus' ? start('break', opt.rest * 60_000, rounds + 1) : start('focus', opt.work * 60_000, rounds)
  const label = s.running ? 'Pause' : s.done ? (s.phase === 'focus' ? 'Start break' : 'Start focus') : 'Start'
  const title = s.done ? (s.phase === 'focus' ? 'Time for a break' : 'Break is over') : s.phase === 'focus' ? 'Focus' : 'Break'
  const color = s.phase === 'focus' ? 'var(--w-accent)' : 'var(--w-accent2)'
  return (
    <div className="w-body gap-2 !py-3">
      <div className="flex justify-between gap-2 text-[13px]"><span className="truncate font-medium">{title}</span><span className="w-muted shrink-0 tnum">{rounds} today</span></div>
      <Fit max={120}>{clock(Math.ceil(s.left / 1000) * 1000)}</Fit>
      <div className="w-track shrink-0"><i style={{ width: `${(1 - Math.min(1, s.left / s.total)) * 100}%`, background: color }} /></div>
      <div className="flex shrink-0 items-center gap-2 text-[13px]">
        <button disabled={busy} onClick={main} className="flex items-center gap-1.5 rounded-md px-3 py-1" style={{ background: 'var(--w-fill)' }}>{s.running ? <Pause size={14} /> : <Play size={14} />}{label}</button>
        <button aria-label="Reset timer" title="Reset timer" disabled={busy} onClick={() => once(async () => setOpt({ phase: 'focus', ends: 0, paused: 0, timer: '' }))} className="w-muted p-1"><RotateCcw size={15} /></button>
      </div>
    </div>
  )
}

// ── World clock ──

export const cities: [string, string][] = [
  ['', 'None'], ['Pacific/Honolulu', 'Honolulu'], ['America/Los_Angeles', 'Los Angeles'], ['America/Denver', 'Denver'], ['America/Chicago', 'Chicago'], ['America/New_York', 'New York'], ['America/Sao_Paulo', 'São Paulo'],
  ['Atlantic/Reykjavik', 'Reykjavík'], ['Europe/London', 'London'], ['Europe/Oslo', 'Oslo'], ['Europe/Paris', 'Paris'], ['Europe/Berlin', 'Berlin'], ['Europe/Madrid', 'Madrid'], ['Europe/Athens', 'Athens'], ['Europe/Istanbul', 'Istanbul'],
  ['Africa/Cairo', 'Cairo'], ['Africa/Lagos', 'Lagos'], ['Africa/Nairobi', 'Nairobi'], ['Africa/Johannesburg', 'Johannesburg'], ['Asia/Dubai', 'Dubai'], ['Asia/Karachi', 'Karachi'], ['Asia/Kolkata', 'Delhi'], ['Asia/Bangkok', 'Bangkok'],
  ['Asia/Singapore', 'Singapore'], ['Asia/Shanghai', 'Shanghai'], ['Asia/Seoul', 'Seoul'], ['Asia/Tokyo', 'Tokyo'], ['Australia/Sydney', 'Sydney'], ['Pacific/Auckland', 'Auckland'],
]

/** The time in a zone, and how many days ahead or behind it is. */
export function zoneTime(zone: string, now: Date, h24: boolean, home?: string) {
  const day = (timeZone?: string) => Date.parse(now.toLocaleDateString('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }))
  return { time: now.toLocaleTimeString(h24 ? 'en-GB' : 'en-US', { timeZone: zone, hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', hourCycle: h24 ? 'h23' : 'h12' }), days: Math.round((day(zone) - day(home)) / 864e5) }
}

export function WorldClockW({ opt }: WidgetProps) {
  const now = useNow(60)
  const h24 = useSettings().general.clock_24h
  const list = [opt.city1, opt.city2, opt.city3, opt.city4].filter(z => cities.some(c => z && c[0] === z)) as string[]
  if (!list.length) return <div className="w-body"><p className="w-muted m-auto text-[13px]">Choose cities in the widget’s settings.</p></div>
  return (
    <div className="w-body justify-evenly gap-1 overflow-y-auto">
      {list.map((z, i) => {
        const t = zoneTime(z, now, h24)
        return <div key={i} className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate text-[13.5px]">{cities.find(c => c[0] === z)![1]}{t.days !== 0 && <span className="w-muted text-[12px]"> {t.days > 0 ? 'Tomorrow' : 'Yesterday'}</span>}</span><span className="w-display shrink-0 text-[22px] leading-tight">{t.time}</span></div>
      })}
    </div>
  )
}

// ── Time progress ──

/** How much of the day, week, month and year has passed, from 0 to 1. */
export function spans(now: Date, monday: boolean) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate()
  const first = d - ((now.getDay() + (monday ? 6 : 0)) % 7)
  const part = (a: Date, b: Date) => (+now - +a) / (+b - +a)
  return { day: part(new Date(y, m, d), new Date(y, m, d + 1)), week: part(new Date(y, m, first), new Date(y, m, first + 7)), month: part(new Date(y, m, 1), new Date(y, m + 1, 1)), year: part(new Date(y, 0, 1), new Date(y + 1, 0, 1)) }
}

export function ProgressW({ opt }: WidgetProps) {
  const now = useNow(60)
  const p = spans(now, useSettings().general.week_starts_monday)
  const rows = ([['day', 'Today'], ['week', 'This week'], ['month', now.toLocaleDateString(undefined, { month: 'long' })], ['year', String(now.getFullYear())]] as const).filter(([k]) => opt[k])
  if (!rows.length) return <div className="w-body"><p className="w-muted m-auto text-[13px]">Choose what to show in the widget’s settings.</p></div>
  return <div className="w-body justify-evenly gap-2 overflow-y-auto">{rows.map(([k, name]) => <div key={k}><div className="mb-1 flex justify-between text-[13px]"><span>{name}</span><span className="w-muted tnum">{Math.floor(p[k] * 100)}%</span></div><div className="w-track"><i style={{ width: `${p[k] * 100}%` }} /></div></div>)}</div>
}

// ── Photos ──

export function PhotoW({ opt, setOpt }: WidgetProps) {
  const { data, error } = usePoll(() => call('wallpapers_list'), 60)
  const every = Number(opt.every) || 0
  useNow(every || 3600)
  const list = (data ?? []).filter(i => i.kind !== 'video')
  if (!list.length) return (
    <div className="w-body items-center justify-center gap-3 text-center text-[13px]">
      <p className="w-muted max-w-[32ch]">{error ?? (data ? 'No pictures yet. Pictures you import under Wallpapers show here.' : 'Loading pictures')}</p>
      {data && <button className="rounded-md px-3 py-1" style={{ background: 'var(--w-fill)' }} onClick={() => call('open_main', { page: 'wallpapers' })}>Open Wallpapers</button>}
    </div>
  )
  const turn = every ? Math.floor(Date.now() / (every * 1000)) % list.length : 0
  const base = Math.max(0, list.findIndex(i => i.id === opt.photo))
  const at = list[(base + turn) % list.length]
  return (
    <div className="group/photo absolute inset-0 overflow-hidden" style={{ borderRadius: 'var(--w-radius)' }}>
      <img src={asset('library', at.file)} alt={at.name} draggable={false} className="size-full" style={{ objectFit: opt.fit }} />
      {list.length > 1 && <button aria-label="Next picture" title="Next picture" onClick={() => setOpt({ photo: list[(base + 1) % list.length].id })} className="absolute right-2 bottom-2 grid size-8 place-items-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover/photo:opacity-100"><ChevronRight size={18} /></button>}
    </div>
  )
}
