import { CalendarDays, ChartNoAxesColumn, Clock, CloudSun, Cpu, Flame, Globe, HardDrive, Hourglass, Image, ListTodo, BellRing, MicVocal, Music, StickyNote, Timer, Type, Volume2, Wifi, type LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'
import type { Widget, WidgetKind } from '@/types'
import { CalendarW, ClockW, CountdownW, TextW } from './time'
import { HabitsW, NotesW, RemindersW, TasksW } from './planner'
import { NetworkW, StorageW, SystemW, WeatherW } from './live'
import { LyricsW, MusicW, VolumeW } from './music'
import { cities, FocusW, PhotoW, ProgressW, WorldClockW } from './extra'

export type Option =
  | { key: string; label: string; type: 'toggle'; default: boolean }
  | { key: string; label: string; type: 'choice'; default: string; choices: [string, string][] }
  | { key: string; label: string; type: 'text'; default: string }
  | { key: string; label: string; type: 'range'; default: number; min: number; max: number; /** px when left out */ unit?: string }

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
  music: { name: 'Music', about: 'What is playing, with controls', icon: Music, min: [220, 110], options: [{ key: 'variant', label: 'Style', type: 'choice', default: 'card', choices: [['card', 'Card'], ['cover', 'Full cover'], ['record', 'Spinning record']] }], view: MusicW },
  lyrics: { name: 'Lyrics', about: 'Follows the song line by line', icon: MicVocal, min: [200, 140], options: [{ key: 'song', label: 'Show song name', type: 'toggle', default: true }], view: LyricsW },
  volume: { name: 'Volume', about: 'Change or mute the sound', icon: Volume2, min: [160, 90], options: [], view: VolumeW },
  focus: { name: 'Focus timer', about: 'Work and break rounds', icon: Timer, min: [180, 140], options: [{ key: 'work', label: 'Focus for', type: 'range', default: 25, min: 5, max: 90, unit: 'min' }, { key: 'rest', label: 'Break for', type: 'range', default: 5, min: 1, max: 30, unit: 'min' }], view: FocusW },
  world_clock: { name: 'World clock', about: 'The time in up to four cities', icon: Globe, min: [160, 90], options: ['America/New_York', 'Europe/London', 'Asia/Tokyo', ''].map((z, i) => ({ key: `city${i + 1}`, label: `City ${i + 1}`, type: 'choice' as const, default: z, choices: cities })), view: WorldClockW },
  progress: { name: 'Time progress', about: 'How far into the day, week, month and year', icon: ChartNoAxesColumn, min: [160, 90], options: ([['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']] as const).map(([key, label]) => ({ key, label, type: 'toggle' as const, default: true })), view: ProgressW },
  photo: { name: 'Photos', about: 'Pictures you imported as wallpapers', icon: Image, min: [160, 90], options: [
    { key: 'every', label: 'Change picture', type: 'choice', default: '0', choices: [['0', 'Only when I click'], ['60', 'Every minute'], ['600', 'Every 10 minutes'], ['3600', 'Every hour']] },
    { key: 'fit', label: 'Fit', type: 'choice', default: 'cover', choices: [['cover', 'Fill'], ['contain', 'Show all']] }], view: PhotoW },
}
export const kinds = Object.keys(registry) as WidgetKind[]

/** Style choices every widget has. */
export const styleOptions: Option[] = [{ key: 'bare', label: 'Hide background', type: 'toggle', default: false }]
export const options = (k: WidgetKind) => Object.fromEntries([...registry[k].options, ...styleOptions].map(o => [o.key, o.default]))
