import type * as T from './generated'

export type DeepPartial<X> = X extends (infer _)[] ? X : X extends object ? { [K in keyof X]?: DeepPartial<X[K]> } : X
type Cmd<A, R> = { args: A; result: R }
type Id = { id: string }

/** Every command the backend accepts. Names match `src-tauri/src/commands/mod.rs`. */
export interface Commands {
  settings_get: Cmd<void, T.Settings>
  settings_update: Cmd<{ patch: DeepPartial<T.Settings> }, T.Settings>
  settings_reset: Cmd<void, T.Settings>
  backup_create: Cmd<{ path: string }, null>
  backup_restore: Cmd<{ path: string }, null>
  app_info: Cmd<void, T.AppInfo>
  module_restart: Cmd<void, null>
  secret_set: Cmd<{ name: 'openweathermap'; value: string | null }, null>
  secret_exists: Cmd<{ name: 'openweathermap' }, boolean>
  open_data_folder: Cmd<void, null>
  restore_windows_wallpaper: Cmd<void, boolean>
  uninstall_cleanup: Cmd<void, null>
  update_get: Cmd<void, T.UpdateState>
  update_check: Cmd<void, T.UpdateState>
  update_install: Cmd<void, null>
  update_dismiss: Cmd<void, null>
  app_quit: Cmd<void, null>
  hotkey_error: Cmd<void, string | null>
  open_main: Cmd<{ page: string | null }, null>

  monitors_get: Cmd<void, T.MonitorInfo[]>
  region_set: Cmd<{ rects: T.Region[] | null }, null>
  widgets_get: Cmd<void, T.Widget[]>
  widget_add: Cmd<{ kind: T.WidgetKind; monitor: string; x: number; y: number; config: Record<string, unknown> }, T.Widget>
  widget_update: Cmd<{ widget: T.Widget }, T.Widget>
  widget_remove: Cmd<Id, null>
  widget_restack: Cmd<Id & { front: boolean }, null>
  layouts_list: Cmd<void, T.Layout[]>
  layout_save: Cmd<{ name: string; id: string | null }, T.Layout>
  layout_load: Cmd<Id, null>
  layout_delete: Cmd<Id, null>

  dock_get: Cmd<void, T.DockItem[]>
  dock_set: Cmd<{ items: T.DockItem[] }, null>
  dock_add_path: Cmd<{ path: string }, T.DockItem>
  dock_add_app: Cmd<Id & { name: string }, T.DockItem>
  dock_set_icon: Cmd<Id & { path: string }, null>
  dock_launch: Cmd<Id & { newWindow: boolean }, null>
  dock_open_apps: Cmd<void, T.OpenApp[]>
  windows_activate: Cmd<{ handles: number[] }, null>
  window_close: Cmd<{ handle: number }, null>
  dock_bar_set: Cmd<{ bar: T.Region }, null>
  dock_covered: Cmd<void, boolean>
  shell_open: Cmd<{ what: T.ShellKey }, null>
  dock_layouts_list: Cmd<void, T.DockLayout[]>
  dock_layout_save: Cmd<{ name: string }, T.DockLayout>
  dock_layout_load: Cmd<Id, null>
  dock_layout_delete: Cmd<Id, null>
  media_moved: Cmd<void, null>

  themes_list: Cmd<void, T.Theme[]>
  theme_active: Cmd<void, T.Theme>
  theme_apply: Cmd<Id & { parts: T.Parts }, T.Theme>
  theme_save: Cmd<{ theme: T.Theme }, T.Theme>
  theme_delete: Cmd<Id, null>
  theme_export: Cmd<Id & { path: string }, null>
  theme_import: Cmd<{ path: string }, T.Theme>

  wallpapers_list: Cmd<void, T.LibraryItem[]>
  wallpaper_import: Cmd<{ path: string }, T.LibraryItem>
  wallpaper_delete: Cmd<Id, null>
  wallpaper_assignments: Cmd<void, T.Assignments>
  wallpaper_assign: Cmd<{ monitor: string; assignment: T.Assignment | null }, null>
  wallpaper_resolve: Cmd<{ monitor: string }, T.Resolved>
  wallpaper_hidden: Cmd<void, string[]>
  playback_get: Cmd<void, T.Playback>
  playback_toggle: Cmd<{ paused: boolean }, T.Playback>
  playlists_list: Cmd<void, T.Playlist[]>
  playlist_save: Cmd<{ playlist: T.Playlist }, null>
  playlist_delete: Cmd<Id, null>
  schedules_list: Cmd<void, T.Schedule[]>
  schedule_save: Cmd<{ schedule: T.Schedule }, null>
  schedule_delete: Cmd<Id, null>

  projects_list: Cmd<void, T.Project[]>
  project_save: Cmd<{ project: T.Project }, null>
  project_delete: Cmd<Id, null>
  collections_list: Cmd<void, T.Collection[]>
  collection_save: Cmd<{ collection: T.Collection }, null>
  collection_delete: Cmd<Id, null>
  asset_import: Cmd<{ path: string }, T.Asset>
  asset_import_bytes: Cmd<{ data: string }, T.Asset>
  asset_dir: Cmd<{ kind: 'library' | 'creative' | 'icons' }, string>
  creative_export: Cmd<{ path: string; data: string }, null>

  tasks_list: Cmd<void, T.Task[]>
  task_save: Cmd<{ item: T.Task }, T.Task>
  task_delete: Cmd<Id, null>
  reminders_list: Cmd<void, T.Reminder[]>
  reminder_save: Cmd<{ item: T.Reminder }, T.Reminder>
  reminder_delete: Cmd<Id, null>
  habits_list: Cmd<void, T.Habit[]>
  habit_save: Cmd<{ item: T.Habit }, T.Habit>
  habit_delete: Cmd<Id, null>
  notes_list: Cmd<void, T.Note[]>
  note_save: Cmd<{ item: T.Note }, T.Note>
  note_delete: Cmd<Id, null>
  countdowns_list: Cmd<void, T.Countdown[]>
  countdown_save: Cmd<{ item: T.Countdown }, T.Countdown>
  countdown_delete: Cmd<Id, null>
  weather_get: Cmd<void, T.WeatherNow>
  weather_places: Cmd<{ query: string }, T.Place[]>

  apps_list: Cmd<void, T.AppEntry[]>
  app_launch: Cmd<Id, null>
  app_icon: Cmd<{ target: string; isApp: boolean }, string | null>
  file_open: Cmd<{ path: string }, null>
  file_reveal: Cmd<{ path: string }, null>
  files_search: Cmd<{ query: string }, T.FileHit[]>
  files_recent: Cmd<void, T.FileHit[]>
  index_status: Cmd<void, T.IndexStatus>
  index_rebuild: Cmd<void, null>
  clips_list: Cmd<{ query: string }, T.Clip[]>
  clip_copy: Cmd<{ id: number }, null>
  clip_pin: Cmd<{ id: number; pinned: boolean }, null>
  clip_delete: Cmd<{ id: number }, null>
  clips_clear: Cmd<{ pinnedToo: boolean }, null>
  palette_toggle: Cmd<void, null>

  system_stats: Cmd<void, T.Stats>
  system_disks: Cmd<void, T.Disk[]>
  system_gpus: Cmd<void, T.Gpu[]>
  volume_get: Cmd<void, T.Volume>
  volume_set: Cmd<{ level: number }, T.Volume>
  mute_set: Cmd<{ muted: boolean }, T.Volume>
  brightness_get: Cmd<void, T.Brightness[]>
  brightness_set: Cmd<{ kind: string; index: number; level: number }, number>
  radios_get: Cmd<void, T.Radio[]>
  radio_set: Cmd<{ kind: string; on: boolean }, T.Radio[]>
  power_action: Cmd<{ action: T.PowerAction }, null>
  media_get: Cmd<void, T.MediaInfo>
  media_control: Cmd<{ action: T.MediaAction }, null>
  media_lyrics: Cmd<void, T.LyricLine[]>
  gaming_get: Cmd<void, T.GamingState>
  gaming_force: Cmd<{ on: boolean }, null>
  notifications_request: Cmd<void, boolean>
  notices_get: Cmd<void, T.Notice[]>
  notice_open: Cmd<Id, null>
  notices_clear: Cmd<void, null>
  notice_test: Cmd<void, null>
}
