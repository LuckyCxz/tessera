import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useDocs, useNow } from '@/hooks/useLive'
import { useSettings } from '@/stores/app'
import { cx } from '@/components/ui'
import type { WidgetProps } from './registry'

export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Fits one line of text to its box, so a clock always fills its widget. */
export function Fit({ children, className, max = 400 }: { children: string; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, set] = useState(40)
  const len = children.length
  useEffect(() => {
    const el = ref.current!, t = el.firstElementChild as HTMLElement
    const fit = () => { const cur = parseFloat(getComputedStyle(t).fontSize) || 40; if (t.offsetWidth) set(Math.min(max, el.clientHeight * 1.02, (cur * el.clientWidth * 0.985) / t.offsetWidth)) }
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [len, max])
  return <div ref={ref} className={cx('flex min-h-0 w-full flex-1 items-center overflow-hidden', className)}><span className="w-display leading-[.9] whitespace-nowrap" style={{ fontSize: size }}>{children}</span></div>
}

export function ClockW({ opt, widget }: WidgetProps) {
  const now = useNow(opt.seconds || opt.variant === 'analog' ? Math.max(1, widget.refresh || 1) : 60)
  const h24 = useSettings().general.clock_24h
  const hh = h24 ? String(now.getHours()).padStart(2, '0') : String(now.getHours() % 12 || 12)
  const time = `${hh}:${String(now.getMinutes()).padStart(2, '0')}${opt.seconds ? ':' + String(now.getSeconds()).padStart(2, '0') : ''}`
  const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  const j = { left: 'justify-start text-left', center: 'justify-center text-center', right: 'justify-end text-right' }[opt.align as 'left']
  if (opt.variant === 'analog') return <Analog now={now} seconds={opt.seconds} />
  return (
    <div className="w-body !py-3">
      <Fit className={j}>{time}</Fit>
      {opt.variant !== 'digital' && <div className={cx('shrink-0 truncate pt-1 text-[clamp(12px,10cqh,19px)]', j, opt.variant === 'date' && 'w-muted')}>{date}</div>}
    </div>
  )
}

function Analog({ now, seconds }: { now: Date; seconds: boolean }) {
  const s = now.getSeconds(), m = now.getMinutes() + s / 60, h = (now.getHours() % 12) + m / 60
  const hand = (deg: number, len: number, w: number, c: string) => <line x1="0" y1={len * 0.16} x2="0" y2={-len} stroke={c} strokeWidth={w} strokeLinecap="round" transform={`rotate(${deg})`} />
  return (
    <div className="w-body items-center justify-center !p-3">
      <svg viewBox="-50 -50 100 100" className="h-full max-w-full" role="img" aria-label={now.toLocaleTimeString()}>
        {Array.from({ length: 60 }, (_, i) => <line key={i} y1={-46} y2={i % 5 ? -44.6 : -40} stroke="var(--w-text)" opacity={i % 5 ? 0.3 : 0.8} strokeWidth={i % 5 ? 0.6 : 1.4} strokeLinecap="round" transform={`rotate(${i * 6})`} />)}
        {hand(h * 30, 24, 3.4, 'var(--w-text)')}{hand(m * 6, 36, 2.2, 'var(--w-text)')}{seconds && hand(s * 6, 39, 0.9, 'var(--w-accent2)')}
        <circle r="2.4" fill="var(--w-accent2)" />
      </svg>
    </div>
  )
}

export function CalendarW(_: WidgetProps) {
  const now = useNow(60)
  const monday = useSettings().general.week_starts_monday
  const [offset, setOffset] = useState(0)
  const { items: tasks } = useDocs('tasks')
  const { items: reminders } = useDocs('reminders')
  const marks = useMemo(() => new Set([...tasks.filter(t => !t.done && t.due).map(t => t.due!), ...reminders.filter(r => !r.done).map(r => isoDate(new Date(r.at)))]), [tasks, reminders])
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const lead = (first.getDay() + (monday ? 6 : 0)) % 7
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const names = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, i + (monday ? 1 : 7)).toLocaleDateString(undefined, { weekday: 'narrow' }))
  const today = isoDate(now)
  return (
    <div className="w-body">
      <div className="mb-2 flex items-center">
        <button className="w-title flex-1 text-left" onClick={() => setOffset(0)}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</button>
        <button aria-label="Previous month" className="w-muted p-1" onClick={() => setOffset(offset - 1)}><ChevronLeft size={16} /></button>
        <button aria-label="Next month" className="w-muted p-1" onClick={() => setOffset(offset + 1)}><ChevronRight size={16} /></button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 place-items-center text-[13px] tnum" style={{ gridAutoRows: 'minmax(0,1fr)' }}>
        {names.map((n, i) => <span key={i} className="w-muted text-[11px]">{n}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={'x' + i} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = isoDate(new Date(first.getFullYear(), first.getMonth(), i + 1))
          return <span key={d} className="relative grid size-7 place-items-center" style={d === today ? { background: 'var(--w-accent)', color: 'var(--w-on)', borderRadius: 'min(50%, var(--w-radius))', fontWeight: 600 } : undefined}>{i + 1}{marks.has(d) && d !== today && <i className="absolute bottom-0 size-1 rounded-full" style={{ background: 'var(--w-accent2)' }} />}</span>
        })}
      </div>
    </div>
  )
}

export function timeLeft(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), p = (n: number) => String(n).padStart(2, '0')
  const clock = `${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
  return d ? `${d}d ${clock.slice(0, 5)}` : clock
}

export function CountdownW({ opt, setOpt, widget }: WidgetProps) {
  const { items, save } = useDocs('countdowns')
  const now = useNow(widget.refresh || 1)
  const c = items.find(i => i.id === opt.countdown) ?? items.find(i => i.at > now.getTime()) ?? items.at(-1)
  const start = (min: number) => save({ id: '', name: `${min} minutes`, at: Date.now() + min * 60000, notify: true, fired: false }).then(n => n && setOpt({ countdown: n.id }))
  const left = c ? c.at - now.getTime() : 0
  return (
    <div className="w-body !py-3">
      <div className="w-muted flex items-center justify-between gap-2 text-[13px]"><span className="truncate">{c ? c.name : 'Start a timer'}</span>
        {(!c || left <= 0) && <span className="flex gap-1">{[5, 15, 25].map(m => <button key={m} onClick={() => start(m)} className="rounded-md px-2 py-0.5" style={{ background: 'var(--w-fill)', color: 'var(--w-text)' }}>{m} min</button>)}</span>}
      </div>
      <Fit max={120}>{c ? (left > 0 ? timeLeft(left) : 'Done') : '00:00:00'}</Fit>
    </div>
  )
}

export function TextW({ opt }: WidgetProps) {
  return <div className="w-body justify-center"><p className="w-display leading-tight break-words whitespace-pre-wrap" style={{ fontSize: opt.size, textAlign: opt.align }}>{opt.text}</p></div>
}
