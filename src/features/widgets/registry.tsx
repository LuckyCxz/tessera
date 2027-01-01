import { CalendarDays, Clock, CloudSun, Cpu, Flame, HardDrive, Hourglass, ListTodo, BellRing, StickyNote, Type, Wifi, type LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'
import type { Widget, WidgetKind } from '@/types'
import { CalendarW, ClockW, CountdownW, TextW } from './time'
import { HabitsW, NotesW, RemindersW, TasksW } from './planner'
import { NetworkW, StorageW, SystemW, WeatherW } from './live'

export type Option =
  | { key: string; label: string; type: 'toggle'; default: boolean }
  | { key: string; label: string; type: 'choice'; default: string; choices: [string, string][] }
  | { key: string; label: string; type: 'text'; default: string }
  | { key: string; label: string; type: 'range'; default: number; min: number; max: number }

export interface WidgetProps { widget: Widget; /** merged defaults */ opt: Record<string, never> & Record<string, any>; setOpt: (p: Record<string, unknown>) => void }
interface Def { name: string; about: string; icon: LucideIcon; min: [number, number]; refresh?: [number, number]; options: Option[]; view: ComponentType<WidgetProps> }

const align: Option = { key: 'align', label: 'Alignment', type: 'choice', default: 'left', choices: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] }

export const registry: Record<WidgetKind, Def> = {
  clock: { name: 'Clock', about: 'Time and date in four styles', icon: Clock, min: [120, 60], options: [
    { key: 'variant', label: 'Style', type: 'choice', default: 'date', choices: [['date', 'Time and date'], ['large', 'Large'], ['digital', 'Digital'], ['analog', 'Analogue']] },
    { key: 'seconds', label: 'Show seconds', type: 'toggle', default: false }, align], view: ClockW },
  calendar: { name: 'Calendar', about: 'Month view with your tasks and reminders', icon: CalendarDays, min: [200, 140], options: [], view: CalendarW },
  weather: { name: 'Weather', about: 'Current conditions and forecast', icon: CloudSun, min: [160, 90], refresh: [600, 7200], options: [{ key: 'forecast', label: 'Show forecast', type: 'toggle', default: true }], view: WeatherW },
  tasks: { name: 'Tasks', about: 'Your to-do list', icon: ListTodo, min: [200, 140], options: [{ key: 'done', label: 'Show finished tasks', type: 'toggle', default: false }], view: TasksW },
  reminders: { name: 'Reminders', about: 'What is coming up', icon: BellRing, min: [200, 140], options: [], view: RemindersW },
  habits: { name: 'Habits', about: 'Tick off the week', icon: Flame, min: [200, 140], options: [], view: HabitsW },
  notes: { name: 'Note', about: 'A note you can edit in place', icon: StickyNote, min: [200, 140], options: [{ key: 'size', label: 'Text size', type: 'range', default: 14, min: 11, max: 28 }], view: NotesW },
  countdown: { name: 'Countdown', about: 'Time left until something', icon: Hourglass, min: [120, 60], options: [], view: CountdownW },
  system: { name: 'System', about: 'Processor and memory', icon: Cpu, min: [160, 90], refresh: [1, 30], options: [{ key: 'graph', label: 'Show graph', type: 'toggle', default: true }], view: SystemW },
  network: { name: 'Network', about: 'Connection and speed', icon: Wifi, min: [120, 60], refresh: [1, 30], options: [], view: NetworkW },
  storage: { name: 'Storage', about: 'Space left on each drive', icon: HardDrive, min: [160, 90], refresh: [30, 600], options: [], view: StorageW },
  text: { name: 'Text', about: 'Any words you like', icon: Type, min: [120, 60], options: [{ key: 'text', label: 'Text', type: 'text', default: 'Your text' }, { key: 'size', label: 'Size', type: 'range', default: 24, min: 10, max: 120 }, align], view: TextW },
}
export const kinds = Object.keys(registry) as WidgetKind[]

/** Style choices every widget has. */
export const styleOptions: Option[] = [{ key: 'bare', label: 'Hide background', type: 'toggle', default: false }]
export const options = (k: WidgetKind) => Object.fromEntries([...registry[k].options, ...styleOptions].map(o => [o.key, o.default]))
