import type { Assignments, DockItem, GamingState, IndexStatus, MediaInfo, ModuleStatus, MonitorInfo, Notice, Playback, Settings, Theme, UpdateState, Widget } from './generated'

/** Backend → frontend events. Names match `src-tauri/src/events.rs`. */
export interface Events {
  settings: Settings
  widgets: Widget[]
  theme: Theme
  dock: DockItem[]
  'dock-covered': boolean
  update: UpdateState
  wallpaper: Assignments
  'wallpaper-hidden': string[]
  monitors: MonitorInfo[]
  media: MediaInfo
  notice: Notice
  clipboard: null
  index: IndexStatus
  modules: ModuleStatus[]
  gaming: GamingState
  playback: Playback
  docs: 'tasks' | 'reminders' | 'habits' | 'notes' | 'countdowns'
  'palette-shown': null
  navigate: string
}
