import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { clearMocks, mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import builtin from '../../src-tauri/src/themes/builtin.json'
import { useApp } from '@/stores/app'
import { useNav } from '@/stores/nav'
import { NOTHING } from '@/features/media/useMedia'
import { WidgetCard } from '@/features/widgets/WidgetCard'
import type { Settings, Task, Theme, UpdateState, Widget, WidgetKind } from '@/types'

vi.mock('@/features/wallpaper/scenes', async orig => ({ ...(await orig<object>()), painter: () => null, still: () => '' }))
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const settings = {
  onboarded: true, terms_accepted: 1, updates: { auto_check: true, skipped: '' }, active_theme: 'midnight', general: { launcher_hotkey: 'Ctrl+Alt+Space', close_to_tray: true, clock_24h: true, week_starts_monday: true }, appearance: { mode: 'dark', reduce_motion: true, scale: 1 },
  modules: { widgets: true, wallpaper: false, dock: false, media: false, overlay: false, clipboard: false, files: false, gaming: true }, widgets: { locked: false, snap: true, grid: 8, snap_distance: 10 },
  wallpaper: { shuffle: false, fit: 'cover', muted: true }, performance: { wallpaper_fps: 30, pause_on_fullscreen: true, pause_on_battery: true, sample_seconds: 2 }, privacy: { clipboard_limit: 200, recent_files: false, online_weather: false, online_lyrics: false }, files: { locations: [], exclude: [] },
} as unknown as Settings

let calls: [string, Record<string, unknown>][]
let tasks: Task[]
let refuse = ''
let taken: string | null
let update: UpdateState
beforeEach(() => {
  calls = []; tasks = []; refuse = ''; taken = null; update = { configured: true, checking: false, version: null, changes: [], progress: null, error: null, checked: null, ask: false, just_updated: false }
  mockWindows('main')
  mockIPC((cmd, args) => {
    const a = args as Record<string, never>
    calls.push([cmd, a])
    if (cmd === refuse) throw 'Windows said no'
    switch (cmd) {
      case 'plugin:event|listen': return 1
      case 'tasks_list': return tasks
      case 'task_save': { const t = { ...(a.item as Task), id: (a.item as Task).id || 't1' }; tasks = [...tasks.filter(x => x.id !== t.id), t]; return t }
      case 'wallpaper_resolve': return { type: 'none' }
      case 'widget_add': { const w = { id: 'w1', kind: a.kind, monitor: '', x: 40, y: 40, w: 320, h: 150, z: 1, locked: false, opacity: 1, refresh: 1, config: {} } as Widget; useApp.setState({ widgets: [w] }); return w }
      case 'settings_update': { const s = structuredClone(useApp.getState().settings) as never as Record<string, object>; for (const [k, v] of Object.entries(a.patch as object)) s[k] = { ...s[k], ...v }; return s }
      case 'projects_list': return []
      case 'clips_list': case 'reminders_list': case 'countdowns_list': case 'wallpapers_list': return []
      case 'media_get': return { ...NOTHING, available: true, app: 'Spotify.exe', title: 'Test song', artist: 'Test artist', playing: true, duration_ms: 200000, can_toggle: true, can_next: true }
      case 'volume_get': return { level: 40, muted: false, device: 'Speakers' }
      case 'countdown_save': return { ...(a.item as object), id: 'c1' }
      case 'update_get': return update
      case 'hotkey_error': return taken
      case 'index_status': return { running: false, files: 0, finished: null, skipped: 0 }
      default: return null
    }
  })
  Object.assign(window, { __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} } })
  useNav.setState({ page: 'desktop', sub: '' })
  useApp.setState({ ready: true, settings, theme: builtin[0] as unknown as Theme, widgets: [], toasts: [], monitors: [{ id: 'A', number: 1, x: 0, y: 0, width: 1920, height: 1080, scale: 1, primary: true, work: { x: 0, y: 0, width: 1920, height: 1040 } }] })
})
// Listeners detach asynchronously, so let that finish before the mocks go away.
afterEach(async () => { cleanup(); await new Promise(r => setTimeout(r, 20)); clearMocks() })
const open = async () => { const { default: App } = await import('@/app/App'); render(<App />); return userEvent.setup() }

it('adds a widget from the gallery and opens its settings', async () => {
  const u = await open()
  await u.click(await screen.findByRole('button', { name: 'Add your first widget' }))
  await u.click(await screen.findByRole('button', { name: /^Clock/ }))
  expect(calls.find(c => c[0] === 'widget_add')![1]).toMatchObject({ kind: 'clock', monitor: '' })
  expect(await screen.findByRole('heading', { name: 'Clock' })).toBeTruthy()
  await u.click(screen.getByRole('button', { name: 'Remove' }))
  expect(calls.some(c => c[0] === 'widget_remove')).toBe(true)
})

const card = (kind: WidgetKind, config = {}, onConfig?: (w: Widget) => void) => render(<WidgetCard widget={{ id: kind, kind, monitor: '', x: 0, y: 0, w: 320, h: 200, z: 1, locked: false, opacity: 1, refresh: 0, config }} onConfig={onConfig} />)

it('music widget shows the song in every style and controls the player', async () => {
  const u = userEvent.setup()
  for (const variant of ['card', 'cover', 'record']) {
    card('music', { variant })
    expect(await screen.findByText('Test song')).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Pause' }))
    expect(calls.filter(c => c[0] === 'media_control').at(-1)![1]).toEqual({ action: { type: 'toggle' } })
    cleanup()
  }
})

it('lyrics stay offline until they are turned on', async () => {
  card('lyrics')
  expect(await screen.findByRole('button', { name: 'Open privacy settings' })).toBeTruthy()
  expect(calls.some(c => c[0] === 'media_lyrics')).toBe(false)
})

it('the other new widgets show their content', async () => {
  card('volume'); expect(await screen.findByText('40%')).toBeTruthy()
  card('world_clock'); expect(await screen.findByText('Tokyo')).toBeTruthy()
  card('progress'); expect(await screen.findByText('This week')).toBeTruthy()
  card('photo'); expect(await screen.findByRole('button', { name: 'Open Wallpapers' })).toBeTruthy()
  expect(screen.queryByText(/stopped working/)).toBeNull()
})

it('focus timer starts with a notification set for the end', async () => {
  const saved: Widget[] = []
  card('focus', {}, w => saved.push(w))
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Start' }))
  await waitFor(() => expect(saved).toHaveLength(1))
  const item = calls.find(c => c[0] === 'countdown_save')![1].item as { at: number; notify: boolean }
  expect(item.notify).toBe(true)
  expect(saved[0].config).toMatchObject({ phase: 'focus', ends: item.at, timer: 'c1' })
})

it('navigates, and adds and finishes a task', async () => {
  const u = await open()
  await u.click(screen.getByRole('button', { name: 'Planner' }))
  await u.type(await screen.findByLabelText('New task', {}, { timeout: 4000 }), 'Water plants{Enter}')
  expect(tasks[0]).toMatchObject({ title: 'Water plants', done: false })
})

it('a refused setting shows why and stays off', async () => {
  const u = await open()
  refuse = 'settings_update'
  act(() => useNav.getState().go('settings:general'))
  const files = await screen.findByRole('switch', { name: 'File search' }, { timeout: 4000 })
  await u.click(files)
  expect(await screen.findByText('Windows said no')).toBeTruthy()
  expect(files.getAttribute('aria-checked')).toBe('false')
})

it('says when another app has the search shortcut, and tries again on request', async () => {
  taken = 'Ctrl+Alt+Space can\'t be used. Another app may already have it.'
  const u = await open()
  expect(await screen.findByText(/Choose another search shortcut/)).toBeTruthy()
  act(() => useNav.getState().go('settings:general'))
  expect(await screen.findByText(taken, {}, { timeout: 4000 })).toBeTruthy()
  taken = null
  await u.click(screen.getByRole('button', { name: 'Ctrl+Alt+Space' }))
  fireEvent.keyDown(screen.getByRole('button', { name: 'Press a shortcut' }), { key: ' ', code: 'Space', ctrlKey: true, shiftKey: true })
  expect(await screen.findByText(/Opens search from anywhere/)).toBeTruthy()
  expect(calls.find(c => c[0] === 'settings_update')![1]).toEqual({ patch: { general: { launcher_hotkey: 'Ctrl+Shift+Space' } } })
})

it('clipboard history asks before collecting anything', async () => {
  const u = await open()
  await u.click(screen.getByRole('button', { name: 'Files and clipboard' }))
  await u.click(await screen.findByRole('radio', { name: 'Clipboard' }, { timeout: 4000 }))
  expect(calls.some(c => c[0] === 'clips_list' && useApp.getState().settings.modules.clipboard)).toBe(false)
  await u.click(screen.getByRole('button', { name: 'Turn on clipboard history' }))
  await waitFor(() => expect(useApp.getState().settings.modules.clipboard).toBe(true))
})

it('a page that crashes does not take the app with it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await open()
  act(() => useNav.getState().go('settings:startup')) // the mock settings have no startup block
  expect(await screen.findByText('This page stopped working', {}, { timeout: 4000 })).toBeTruthy()
  act(() => useNav.getState().go('settings:general'))
  expect(await screen.findByRole('switch', { name: 'File search' })).toBeTruthy()
  vi.restoreAllMocks()
})

it('keeps a shape even when the mouse is released at once', async () => {
  Object.assign(Element.prototype, { setPointerCapture() {} })
  const u = await open()
  await u.click(screen.getByRole('button', { name: 'Canvas' }))
  await u.click(await screen.findByRole('button', { name: 'New canvas' }, { timeout: 4000 }))
  await u.click(await screen.findByRole('button', { name: 'Rectangle (R)' }))
  const svg = document.querySelector('svg.touch-none')!
  act(() => { // one batch: no render between move and release
    fireEvent.pointerDown(svg, { button: 0, pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 90, clientY: 60 })
    fireEvent.pointerUp(svg, { pointerId: 1 })
  })
  expect(await screen.findByRole('heading', { name: 'Rectangle' })).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(false)
  await u.click(screen.getByRole('button', { name: 'Undo' }))
  expect(document.querySelectorAll('[data-id]')).toHaveLength(0)
})

const offer = () => { update = { ...update, version: '0.4.0', ask: true, changes: [{ version: '0.4.0', date: '2027-02-01', notes: ['Faster dock'] }, { version: '0.3.1', date: '2027-01-10', notes: ['Fixed the clock'] }] } }

it('offers an update with every missed change, and installs only when asked', async () => {
  offer()
  const u = await open()
  expect(await screen.findByText('Faster dock')).toBeTruthy()
  expect(screen.getByText('Fixed the clock')).toBeTruthy()
  expect(calls.some(c => c[0] === 'update_install')).toBe(false)
  await u.click(screen.getByRole('button', { name: 'Update and restart' }))
  expect(calls.some(c => c[0] === 'update_install')).toBe(true)
})

it('remembers a skipped version', async () => {
  offer()
  const u = await open()
  await u.click(await screen.findByRole('button', { name: 'Skip this version' }))
  expect(calls.find(c => c[0] === 'settings_update')![1]).toEqual({ patch: { updates: { skipped: '0.4.0' } } })
})

it('asks for the terms before anything else', async () => {
  offer()
  useApp.setState({ settings: { ...settings, terms_accepted: 0 } })
  const u = await open()
  expect(screen.queryByText('Faster dock')).toBeNull()
  await u.click(await screen.findByRole('button', { name: 'Accept' }))
  expect(calls.find(c => c[0] === 'settings_update')![1]).toEqual({ patch: { terms_accepted: 1 } })
})

const overlay = { shape: 'notch', size: 1, radius: 22, background: '', tab_music: true, tab_notices: true, tab_reminders: true, tab_clipboard: true, tab_controls: true, quiet: false, position: 'center', margin: 8, duration: 5, opacity: 0.94, show_clock: true, show_media: true, show_network: false, show_battery: false, show_system: false, message: '', windows_notifications: true, hide_content: false, calls: true, messages: true, email: true, other: true, reminders: true }
const message = { id: 'w7', category: 'messages', app: 'Discord', title: 'Sam', body: 'are you coming?', at: Date.now(), can_open: true }
/** Opens the notch page and returns a way to deliver backend events to it. */
const notch = async (o = {}, notices: object[] = []) => {
  const handlers: Record<string, (e: unknown) => void> = {}
  let n = 0
  const held: Record<number, (e: unknown) => void> = {}
  mockIPC((cmd, args) => {
    const a = args as Record<string, never>
    calls.push([cmd, a])
    if (cmd === refuse) throw 'Windows said no'
    if (cmd === 'plugin:event|listen') { handlers[a.event as string] = held[a.handler as number]; return ++n }
    if (cmd === 'notices_get') return notices
    if (cmd === 'media_get') return NOTHING
    if (cmd === 'reminders_list') return []
    if (cmd === 'settings_update') return { ...settings, overlay: { ...overlay, ...o, ...(a.patch as { overlay: object }).overlay } }
    return null
  })
  const tauri = (window as unknown as { __TAURI_INTERNALS__: { transformCallback: (fn: (e: unknown) => void, once?: boolean) => number } }).__TAURI_INTERNALS__
  const was = tauri.transformCallback
  tauri.transformCallback = (fn, once) => { const id = was(fn, once); held[id] = fn; return id }
  useApp.setState({ settings: { ...settings, overlay: { ...overlay, ...o } } as unknown as Settings })
  const { OverlayView } = await import('@/features/overlay/OverlayView')
  const r = render(<OverlayView />)
  await waitFor(() => expect(handlers.notice).toBeTruthy())
  return { send: (p: object) => act(() => handlers.notice({ event: 'notice', id: 1, payload: p })), root: r.container.querySelector('.h-max')! }
}

it('a message pops out of the notch and a click opens its chat', async () => {
  const u = userEvent.setup()
  const { send } = await notch()
  send(message)
  expect(await screen.findByRole('img', { name: 'Discord' })).toBeTruthy()
  await u.click(await screen.findByTitle('Open in Discord'))
  expect(calls.find(c => c[0] === 'notice_open')![1]).toEqual({ id: 'w7' })
  await waitFor(() => expect(screen.queryByTitle('Open in Discord')).toBeNull())
  expect(screen.queryByLabelText('1 unread')).toBeNull()
})

it('says why when a chat could not be opened', async () => {
  const u = userEvent.setup()
  const { send } = await notch()
  refuse = 'notice_open'
  send(message)
  await u.click(await screen.findByTitle('Open in Discord'))
  expect((await screen.findByRole('alert')).textContent).toBe('Windows said no')
})

it('do not disturb keeps messages in the list without a pop-up', async () => {
  const { send, root } = await notch({ quiet: true })
  send(message)
  expect(await screen.findByLabelText('1 unread')).toBeTruthy()
  expect(screen.queryByText('are you coming?')).toBeNull()
  fireEvent.mouseEnter(root)
  expect(await screen.findByText('are you coming?')).toBeTruthy()
  expect(screen.getByRole('tab', { name: 'Notifications' }).getAttribute('aria-selected')).toBe('true')
})

it('hovering opens the notch, and the list can be cleared', async () => {
  const u = userEvent.setup()
  const { root } = await notch({}, [message, { ...message, id: 'r1', title: 'Tea', body: 'Ready', can_open: false }])
  fireEvent.mouseEnter(root)
  expect(screen.queryByRole('tab', { name: 'Clipboard' })).toBeNull()
  await u.click(await screen.findByRole('tab', { name: 'Notifications' }))
  expect(screen.getByText('Tea').closest('button')).toBeNull()
  await u.click(screen.getByRole('button', { name: 'Clear all' }))
  await waitFor(() => expect(screen.queryByText('Tea')).toBeNull())
  expect(calls.some(c => c[0] === 'notices_clear')).toBe(true)
})
