import { create } from 'zustand'
import { call, errorText, loadDirs, on } from '@/services/ipc'
import type { DeepPartial } from '@/types/commands'
import type { Assignments, DockItem, MonitorInfo, Playback, Settings, Theme, Widget } from '@/types'
import { applyTheme } from '@/styles/theme'

interface Toast { id: number; text: string; bad: boolean }
interface AppStore {
  ready: boolean
  fatal: string | null
  settings: Settings
  theme: Theme
  widgets: Widget[]
  monitors: MonitorInfo[]
  dock: DockItem[]
  wallpapers: Assignments
  playback: Playback
  toasts: Toast[]
}

// Real values arrive before `ready` turns true; nothing renders until then.
export const useApp = create<AppStore>(() => ({
  ready: false, fatal: null, settings: null!, theme: null!, widgets: [], monitors: [], dock: [], wallpapers: { monitors: {} }, playback: { paused: false, reason: null }, toasts: [],
}))

export const useSettings = () => useApp(s => s.settings)

const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
function paint() {
  const { settings, theme } = useApp.getState()
  if (settings && theme) applyTheme(theme, settings.appearance, darkQuery?.matches ?? true)
}

export async function init() {
  try {
    // Subscribe first so a change during loading is not missed.
    on('settings', settings => { useApp.setState({ settings }); paint() })
    on('theme', theme => { useApp.setState({ theme }); paint() })
    on('widgets', widgets => useApp.setState({ widgets }))
    on('monitors', monitors => useApp.setState({ monitors }))
    on('dock', dock => useApp.setState({ dock }))
    on('wallpaper', wallpapers => useApp.setState({ wallpapers }))
    on('playback', playback => useApp.setState({ playback }))
    darkQuery?.addEventListener('change', paint)
    const [settings, theme, widgets, monitors, dock, wallpapers, playback] = await Promise.all([
      call('settings_get'), call('theme_active'), call('widgets_get'), call('monitors_get'), call('dock_get'), call('wallpaper_assignments'), call('playback_get'), loadDirs(),
    ])
    useApp.setState({ settings, theme, widgets, monitors, dock, wallpapers, playback, ready: true })
    paint()
  } catch (e) {
    useApp.setState({ fatal: errorText(e) })
  }
}

let toastId = 0
export function toast(text: string, bad = false) {
  const id = ++toastId
  useApp.setState(s => ({ toasts: [...s.toasts.slice(-2), { id, text, bad }] }))
  setTimeout(() => useApp.setState(s => ({ toasts: s.toasts.filter(t => t.id !== id) })), bad ? 7000 : 3200)
}

/** Runs an action and reports the outcome. Returns undefined when it failed. */
export async function attempt<T>(p: Promise<T>, done?: string): Promise<T | undefined> {
  try { const r = await p; if (done) toast(done); return r } catch (e) { toast(errorText(e), true); return undefined }
}

/** Settings follow what the backend confirms, so a refused change snaps back. */
export async function patch(p: DeepPartial<Settings>) {
  const settings = await attempt(call('settings_update', { patch: p }))
  if (settings) { useApp.setState({ settings }); paint() }
  return settings
}
