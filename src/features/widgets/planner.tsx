import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { useDocs, useNow } from '@/hooks/useLive'
import { useSettings } from '@/stores/app'
import { isoDate } from './time'
import type { WidgetProps } from './registry'

const Problem = ({ text }: { text: string }) => <p className="w-muted m-auto max-w-[30ch] text-center text-[13px]">{text}</p>

export function Tick({ on, onClick, label, size = 18, color = 'var(--w-accent)' }: { on: boolean; onClick?: () => void; label: string; size?: number; color?: string }) {
  return <button role="checkbox" aria-checked={on} aria-label={label} onClick={onClick} className="grid shrink-0 place-items-center transition-colors" style={{ width: size, height: size, borderRadius: 'min(6px, var(--w-radius))', background: on ? color : 'transparent', boxShadow: on ? 'none' : 'inset 0 0 0 1.5px var(--w-muted)', color: 'var(--w-on)' }}>{on && <Check size={size * 0.72} strokeWidth={3} />}</button>
}

export function TasksW({ opt }: WidgetProps) {
  const { items, save, error } = useDocs('tasks')
  const [text, set] = useState('')
  const list = items.filter(t => opt.done || !t.done).sort((a, b) => +a.done - +b.done || b.priority - a.priority || (a.due ?? '9').localeCompare(b.due ?? '9'))
  const today = isoDate(new Date())
  const add = () => { const title = text.trim(); if (title) { set(''); save({ id: '', title, done: false, due: null, priority: 0, created: Date.now() }) } }
  return (
    <div className="w-body gap-2">
      <div className="w-title flex justify-between">Tasks<span className="w-muted font-normal tnum">{items.filter(t => !t.done).length}</span></div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {error ? <Problem text={error} /> : !list.length && <p className="w-muted pt-1 text-[13px]">Nothing to do. Add a task below.</p>}
        {list.map(t => (
          <li key={t.id} className="flex items-center gap-2.5 py-[5px] text-[13.5px]"><Tick on={t.done} label={t.title} onClick={() => save({ ...t, done: !t.done })} />
            <span className="min-w-0 flex-1 truncate" style={t.done ? { textDecoration: 'line-through', opacity: 0.5 } : undefined}>{t.title}</span>
            {t.due && !t.done && <span className="text-[12px]" style={{ color: t.due < today ? 'var(--w-accent2)' : 'var(--w-muted)' }}>{t.due === today ? 'Today' : new Date(t.due + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>}
          </li>
        ))}
      </ul>
      <input className="w-input" aria-label="New task" placeholder="Add a task" value={text} onChange={e => set(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
    </div>
  )
}

export function when(at: number, now = new Date(), h24 = true) {
  const d = new Date(at)
  const t = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !h24 })
  const days = Math.round((+new Date(d.getFullYear(), d.getMonth(), d.getDate()) - +new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5)
  return days === 0 ? t : days === 1 ? `Tomorrow ${t}` : `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ${t}`
}

export function RemindersW(_: WidgetProps) {
  const { items, save, error } = useDocs('reminders')
  const now = useNow(60)
  const h24 = useSettings().general.clock_24h
  const list = items.filter(r => !r.done).sort((a, b) => a.at - b.at)
  return (
    <div className="w-body gap-2">
      <div className="w-title">Reminders</div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {error ? <Problem text={error} /> : !list.length && <p className="w-muted text-[13px]">Nothing scheduled. Add reminders in the Planner.</p>}
        {list.map(r => <li key={r.id} className="flex items-center gap-2.5 py-1.5 text-[13.5px]"><Tick on={false} label={`Finish ${r.title}`} onClick={() => save({ ...r, done: true })} /><span className="min-w-0 flex-1"><span className="block truncate">{r.title}</span><span className="w-muted block text-[12px]">{when(r.at, now, h24)}</span></span></li>)}
      </ul>
    </div>
  )
}

export function HabitsW({ widget }: WidgetProps) {
  const { items, save, error } = useDocs('habits')
  const now = useNow(60)
  const n = widget.w > 300 ? 7 : 5
  const days = Array.from({ length: n }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n + 1 + i))
  return (
    <div className="w-body">
      <div className="mb-1 grid items-center gap-x-2 text-[11px]" style={{ gridTemplateColumns: `1fr repeat(${n}, 20px)` }}><span className="w-title">Habits</span>{days.map(d => <span key={+d} className="w-muted text-center">{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>)}</div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? <Problem text={error} /> : !items.length && <p className="w-muted text-[13px]">No habits yet. Create one in the Planner.</p>}
        {items.map(h => (
          <div key={h.id} className="grid items-center gap-x-2 py-1.5 text-[13.5px]" style={{ gridTemplateColumns: `1fr repeat(${n}, 20px)` }}>
            <span className="truncate">{h.name}</span>
            {days.map(d => { const k = isoDate(d), on = h.days.includes(k); return <Tick key={k} size={20} on={on} color={h.color} label={`${h.name}, ${d.toLocaleDateString()}`} onClick={() => save({ ...h, days: on ? h.days.filter(x => x !== k) : [...h.days, k] })} /> })}
          </div>
        ))}
      </div>
    </div>
  )
}

export function NotesW({ opt, setOpt }: WidgetProps) {
  const { items, save, error } = useDocs('notes')
  const note = items.find(n => n.id === opt.note) ?? (opt.note ? undefined : items.find(n => n.pinned))
  const [text, set] = useState('')
  const dirty = useRef(false)
  const timer = useRef(0)
  useEffect(() => { if (!dirty.current) set(note?.body ?? '') }, [note?.body, note?.id])
  const commit = async (body: string) => {
    const s = await save({ id: note?.id ?? '', title: body.trim().split('\n')[0].slice(0, 60) || 'Untitled', body, pinned: note?.pinned ?? false, updated: Date.now() })
    dirty.current = false
    if (s && s.id !== opt.note) setOpt({ note: s.id })
  }
  const latest = useRef(commit)
  latest.current = commit
  const change = (v: string) => { set(v); dirty.current = true; clearTimeout(timer.current); timer.current = window.setTimeout(() => latest.current(v), 500) }
  if (error) return <div className="w-body"><Problem text={error} /></div>
  return <div className="w-body"><textarea aria-label="Note" spellCheck={false} placeholder="Write something" className="size-full resize-none bg-transparent leading-relaxed outline-none" style={{ fontSize: opt.size }} value={text} onChange={e => change(e.target.value)} onBlur={() => { if (dirty.current) { clearTimeout(timer.current); commit(text) } }} /></div>
}
