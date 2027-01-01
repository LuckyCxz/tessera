import { useCallback, useEffect, useState } from 'react'
import { call, errorText, on, useEvent } from '@/services/ipc'
import type { Countdown, Habit, Note, Reminder, Stats, Task } from '@/types'

/** Re-renders every `seconds`, aligned to the clock. Stops while the window is hidden. */
export function useNow(seconds = 1) {
  const [now, set] = useState(() => new Date())
  useEffect(() => {
    let t = 0
    const ms = Math.max(1, seconds) * 1000
    const tick = () => { set(new Date()); arm() }
    const arm = () => { clearTimeout(t); if (!document.hidden) t = window.setTimeout(tick, ms - (Date.now() % ms) + 4) }
    const vis = () => (document.hidden ? clearTimeout(t) : tick())
    arm()
    document.addEventListener('visibilitychange', vis)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', vis) }
  }, [seconds])
  return now
}

/** Whether this window is the one being used. */
export function useFocused() {
  const [on, set] = useState(() => document.hasFocus())
  useEffect(() => {
    const f = () => set(document.hasFocus())
    addEventListener('focus', f); addEventListener('blur', f)
    return () => { removeEventListener('focus', f); removeEventListener('blur', f) }
  }, [])
  return on
}

/** Loads a value, refreshes it on an interval (0 = never) and keeps the last error. */
export function usePoll<T>(load: () => Promise<T>, seconds: number, deps: unknown[] = []) {
  const [data, set] = useState<T>()
  const [error, setError] = useState<string>()
  const run = useCallback(() => load().then(d => { set(d); setError(undefined) }, e => setError(errorText(e))), deps)
  useEffect(() => {
    run()
    if (!seconds) return
    const t = setInterval(() => { if (!document.hidden) run() }, seconds * 1000)
    return () => clearInterval(t)
  }, [run, seconds])
  return { data, error, reload: run }
}

export function useStats(seconds: number, keep = 40) {
  const { data, error } = usePoll(() => call('system_stats'), seconds)
  const [history, set] = useState<Stats[]>([])
  useEffect(() => { if (data) set(h => [...h.slice(1 - keep), data]) }, [data])
  return { stats: data, history, error }
}

interface Docs { tasks: Task; reminders: Reminder; habits: Habit; notes: Note; countdowns: Countdown }
const api = {
  tasks: ['tasks_list', 'task_save', 'task_delete'], reminders: ['reminders_list', 'reminder_save', 'reminder_delete'], habits: ['habits_list', 'habit_save', 'habit_delete'],
  notes: ['notes_list', 'note_save', 'note_delete'], countdowns: ['countdowns_list', 'countdown_save', 'countdown_delete'],
} as const

/** A live collection shared by widgets and pages: a change anywhere shows everywhere. */
export function useDocs<K extends keyof Docs>(kind: K) {
  const [items, set] = useState<Docs[K][]>([])
  const [error, setError] = useState<string>()
  const [list, save, del] = api[kind]
  const load = () => (call(list) as Promise<Docs[K][]>).then(i => { set(i); setError(undefined) }, e => setError(errorText(e)))
  useEffect(() => { load() }, [kind])
  useEvent('docs', k => { if (k === kind) load() })
  const fail = (e: unknown) => setError(errorText(e))
  return {
    items, error,
    save: (item: Docs[K]) => (call(save, { item } as never) as Promise<Docs[K]>).catch(e => { fail(e); return undefined }),
    remove: (id: string) => call(del, { id }).catch(fail),
  }
}
export { on }
