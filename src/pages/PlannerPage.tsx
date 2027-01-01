import { Pin, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, ColorInput, cx, Empty, IconButton, Input, Segmented, Select, useConfirm } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { useDocs, useNow } from '@/hooks/useLive'
import { useApp } from '@/stores/app'
import { isoDate, timeLeft } from '@/features/widgets/time'
import { Tick, when } from '@/features/widgets/planner'
import type { Note, Repeat } from '@/types'

type Tab = 'tasks' | 'reminders' | 'habits' | 'notes' | 'countdowns'
const tabs: Record<Tab, string> = { tasks: 'Tasks', reminders: 'Reminders', habits: 'Habits', notes: 'Notes', countdowns: 'Countdowns' }
const views = { tasks: Tasks, reminders: Reminders, habits: Habits, notes: Notes, countdowns: Countdowns }

export default function PlannerPage() {
  const [tab, set] = useState<Tab>('tasks')
  const View = views[tab]
  return <Page title="Planner" actions={<Segmented label="Section" value={tab} onChange={set} options={(Object.keys(tabs) as Tab[]).map(t => ({ value: t, label: tabs[t] }))} />}><div className={cx('h-full', tab !== 'notes' && 'max-w-[760px]')}><View /></div></Page>
}
const Err = ({ text }: { text?: string }) => (text ? <p role="alert" className="mb-3 rounded-control bg-bad/15 px-3 py-2 text-sm text-bad">{text}</p> : null)
const local = (d: Date) => `${isoDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

function Tasks() {
  const { items, save, remove, error } = useDocs('tasks')
  const [title, setTitle] = useState(''), [due, setDue] = useState(''), [priority, setP] = useState('0')
  const add = () => { if (title.trim()) { save({ id: '', title: title.trim(), done: false, due: due || null, priority: +priority, created: Date.now() }); setTitle(''); setDue('') } }
  const open = items.filter(t => !t.done).sort((a, b) => b.priority - a.priority || (a.due ?? '9').localeCompare(b.due ?? '9')), done = items.filter(t => t.done)
  const today = isoDate(new Date())
  const row = (t: (typeof items)[0]) => (
    <li key={t.id} className="group flex h-11 items-center gap-3 border-b border-line"><Checkbox label={t.title} on={t.done} onChange={v => save({ ...t, done: v })} />
      <span className={cx('min-w-0 flex-1 truncate', t.done && 'text-muted line-through')}>{t.title}</span>{t.priority > 0 && !t.done && <span className={cx('text-sm', t.priority > 1 ? 'text-accent2' : 'text-muted')}>{t.priority > 1 ? 'High' : 'Medium'}</span>}
      {t.due && <span className={cx('text-sm tnum', !t.done && t.due < today ? 'text-bad' : 'text-muted')}>{new Date(t.due + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>}
      <IconButton label={`Delete ${t.title}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove(t.id)}><Trash2 /></IconButton></li>
  )
  return <><Err text={error} /><div className="mb-4 flex gap-2"><Input autoFocus aria-label="New task" placeholder="What needs doing?" value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} /><Input type="date" aria-label="Due date" className="!w-40 shrink-0" value={due} onChange={e => setDue(e.target.value)} /><Select label="Priority" value={priority} onChange={setP} options={[{ value: '0', label: 'Normal' }, { value: '1', label: 'Medium' }, { value: '2', label: 'High' }]} /><Button kind="primary" icon={<Plus />} onClick={add}>Add task</Button></div>
    {!items.length && <Empty title="Your list is clear">Tasks you add here also show in the Tasks and Calendar widgets.</Empty>}<ul>{open.map(row)}</ul>{done.length > 0 && <><div className="mt-6 mb-1 flex items-center justify-between"><h2 className="font-semibold">Finished</h2><Button kind="ghost" onClick={() => done.forEach(t => remove(t.id))}>Clear finished</Button></div><ul>{done.map(row)}</ul></>}</>
}

function Reminders() {
  const { items, save, remove, error } = useDocs('reminders')
  const h24 = useApp(s => s.settings.general.clock_24h)
  const now = useNow(30)
  const [title, setTitle] = useState(''), [at, setAt] = useState(() => local(new Date(Date.now() + 3600e3))), [repeat, setR] = useState<Repeat>('none')
  const t = new Date(at).getTime(), ok = title.trim() && t > now.getTime()
  const add = () => { if (ok) { save({ id: '', title: title.trim(), at: t, repeat, done: false }); setTitle('') } }
  const names: Record<Repeat, string> = { none: 'Once', daily: 'Every day', weekdays: 'Weekdays', weekly: 'Every week' }
  return <><Err text={error} /><div className="mb-1 flex gap-2"><Input autoFocus aria-label="Reminder" placeholder="Remind me to" value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} /><Input type="datetime-local" aria-label="When" className="!w-56 shrink-0" value={at} onChange={e => setAt(e.target.value)} /><Select label="Repeat" value={repeat} onChange={setR} options={(Object.keys(names) as Repeat[]).map(v => ({ value: v, label: names[v] }))} /><Button kind="primary" icon={<Plus />} disabled={!ok} onClick={add}>Add reminder</Button></div>
    <p className="mb-4 h-5 text-sm text-muted">{title.trim() && t <= now.getTime() ? 'Choose a time in the future.' : ''}</p>{!items.length && <Empty title="No reminders">Tessera must be running, in the window or the tray, for a reminder to appear.</Empty>}
    <ul>{[...items].sort((a, b) => +a.done - +b.done || a.at - b.at).map(r => <li key={r.id} className="group flex h-12 items-center gap-3 border-b border-line"><Checkbox label={r.title} on={r.done} onChange={v => save({ ...r, done: v })} /><span className={cx('min-w-0 flex-1 truncate', r.done && 'text-muted line-through')}>{r.title}</span>{r.repeat !== 'none' && <span className="text-sm text-muted">{names[r.repeat]}</span>}<span className="text-sm text-muted tnum">{when(r.at, now, h24)}</span><IconButton label={`Delete ${r.title}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove(r.id)}><Trash2 /></IconButton></li>)}</ul></>
}

export function streak(days: string[], today: Date) {
  const set = new Set(days)
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (!set.has(isoDate(d))) d.setDate(d.getDate() - 1) // today still counts as open
  let n = 0
  while (set.has(isoDate(d))) { n++; d.setDate(d.getDate() - 1) }
  return n
}
function Habits() {
  const { items, save, remove, error } = useDocs('habits')
  const accent = useApp(s => s.theme.colors.accent)
  const [name, set] = useState(''), [color, setC] = useState(accent), [goal, setG] = useState('5')
  const [confirm, sure] = useConfirm()
  const today = new Date(), days = Array.from({ length: 21 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - 20 + i))
  const add = () => { if (name.trim()) { save({ id: '', name: name.trim(), color, per_week: +goal, days: [] }); set('') } }
  return <div style={{ ['--w-muted' as string]: 'var(--line)', ['--w-on' as string]: '#10121a', ['--w-radius' as string]: '8px' }}><Err text={error} /><div className="mb-5 flex gap-2"><Input autoFocus aria-label="New habit" placeholder="New habit" value={name} onChange={e => set(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} /><ColorInput label="Colour" value={color} onChange={setC} /><Select label="Goal" value={goal} onChange={setG} options={[1, 2, 3, 4, 5, 6, 7].map(n => ({ value: String(n), label: n === 7 ? 'Every day' : `${n} a week` }))} /><Button kind="primary" icon={<Plus />} onClick={add}>Add habit</Button></div>
    {!items.length && <Empty title="Start with one habit">Tick off days here or on the Habits widget.</Empty>}
    {items.map(h => { const week = days.slice(-7).filter(d => h.days.includes(isoDate(d))).length, s = streak(h.days, today); return <div key={h.id} className="border-b border-line py-3"><div className="mb-2 flex items-center gap-3"><span className="font-medium">{h.name}</span><span className="flex-1 text-sm text-muted">{week} of {h.per_week} in the last 7 days{s > 1 && `, ${s} day streak`}</span><IconButton label={`Delete ${h.name}`} onClick={() => sure('Delete habit?', `“${h.name}” and its history will be removed.`, 'Delete habit', () => remove(h.id))}><Trash2 /></IconButton></div>
      <div className="flex gap-1.5">{days.map(d => { const k = isoDate(d), on = h.days.includes(k); return <span key={k} className="flex flex-1 flex-col items-center gap-1 text-[11px] text-muted tnum"><Tick size={24} on={on} color={h.color} label={`${h.name}, ${d.toLocaleDateString()}`} onClick={() => save({ ...h, days: on ? h.days.filter(x => x !== k) : [...h.days, k] })} />{d.getDate()}</span> })}</div></div> })}{confirm}</div>
}

function Notes() {
  const { items, save, remove, error } = useDocs('notes')
  const [id, setId] = useState('')
  const [confirm, sure] = useConfirm()
  const list = [...items].sort((a, b) => +b.pinned - +a.pinned || b.updated - a.updated)
  const note = list.find(n => n.id === id) ?? list[0]
  const create = async () => { const n = await save({ id: '', title: 'Untitled', body: '', pinned: false, updated: Date.now() }); if (n) setId(n.id) }
  return <div className="flex h-full min-h-80 gap-6"><div className="flex w-60 shrink-0 flex-col"><Err text={error} /><Button icon={<Plus />} onClick={create}>New note</Button><div className="mt-2 min-h-0 flex-1 overflow-y-auto">{list.map(n => <button key={n.id} aria-current={n.id === note?.id} onClick={() => setId(n.id)} className="w-full rounded-control px-3 py-2 text-left aria-[current=true]:bg-fill2"><span className="flex items-center gap-1.5 truncate">{n.pinned && <Pin className="size-3.5 text-accent" />}<span className="truncate">{n.title}</span></span><span className="text-sm text-muted">{new Date(n.updated).toLocaleDateString()}</span></button>)}</div></div>
    {note ? <div className="flex min-w-0 flex-1 flex-col"><NoteEditor key={note.id} note={note} save={save} /><div className="flex justify-end gap-1 pt-2"><IconButton label={note.pinned ? 'Unpin' : 'Pin to the Note widget'} active={note.pinned} onClick={() => save({ ...note, pinned: !note.pinned })}><Pin /></IconButton><IconButton label="Delete note" onClick={() => sure('Delete note?', `“${note.title}” will be removed.`, 'Delete note', () => remove(note.id))}><Trash2 /></IconButton></div></div> : <div className="grid flex-1 place-items-center"><Empty title="No notes yet">Notes save as you type. Pin one to show it in the Note widget.</Empty></div>}{confirm}</div>
}
function NoteEditor({ note, save }: { note: Note; save: (n: Note) => Promise<unknown> }) {
  const [body, set] = useState(note.body)
  const timer = useRef(0), pending = useRef<string | null>(null), latest = useRef(note)
  latest.current = note
  const flush = () => { clearTimeout(timer.current); const b = pending.current; if (b !== null) { pending.current = null; save({ ...latest.current, body: b, title: b.trim().split('\n')[0].slice(0, 60) || 'Untitled', updated: Date.now() }) } }
  useEffect(() => { if (pending.current === null) set(note.body) }, [note.body])
  useEffect(() => flush, [])
  return <textarea aria-label="Note text" value={body} placeholder="Write something" onChange={e => { set(e.target.value); pending.current = e.target.value; clearTimeout(timer.current); timer.current = window.setTimeout(flush, 500) }} onBlur={flush} className="min-h-0 w-full flex-1 resize-none rounded-card bg-fill p-5 text-[15px] leading-relaxed outline-none focus:ring-2 focus:ring-accent" />
}

function Countdowns() {
  const { items, save, remove, error } = useDocs('countdowns')
  const now = useNow(1)
  const [name, setName] = useState(''), [at, setAt] = useState('')
  const t = at ? new Date(at).getTime() : 0
  const add = (n: string, when: number) => save({ id: '', name: n, at: when, notify: true, fired: false })
  return <><Err text={error} /><div className="mb-3 flex gap-2"><Input aria-label="Name" placeholder="Counting down to" value={name} onChange={e => setName(e.target.value)} /><Input type="datetime-local" aria-label="Date and time" className="!w-56 shrink-0" value={at} onChange={e => setAt(e.target.value)} /><Button kind="primary" icon={<Plus />} disabled={!name.trim() || t <= now.getTime()} onClick={() => { add(name.trim(), t); setName(''); setAt('') }}>Add countdown</Button></div>
    <div className="mb-5 flex items-center gap-2 text-sm text-muted">Or start a timer{[5, 10, 25, 45].map(m => <Button key={m} onClick={() => add(`${m} minutes`, Date.now() + m * 60000)}>{m} min</Button>)}</div>{!items.length && <Empty title="Nothing counting down" />}
    <ul>{[...items].sort((a, b) => a.at - b.at).map(c => <li key={c.id} className="group flex h-14 items-center gap-4 border-b border-line"><span className="min-w-0 flex-1"><span className="block truncate">{c.name}</span><span className="text-sm text-muted">{new Date(c.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span></span><span className="display text-xl tnum">{c.at > now.getTime() ? timeLeft(c.at - now.getTime()) : 'Done'}</span><IconButton label={`Delete ${c.name}`} onClick={() => remove(c.id)}><Trash2 /></IconButton></li>)}</ul></>
}
