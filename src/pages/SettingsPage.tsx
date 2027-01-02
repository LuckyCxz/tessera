import { useEffect, useState } from 'react'
import { Button, ColorInput, cx, Group, Input, LazyInput, Row, Segmented, Select, Slider, Toggle, useConfirm } from '@/components/ui'
import { Mark } from '@/app/App'
import { LegalDialog, type LegalDoc } from '@/app/Terms'
import { useUpdate } from '@/app/UpdatePrompt'
import { call, errorText, useEvent } from '@/services/ipc'
import { pickFile, pickSave } from '@/services/pick'
import { attempt, patch, toast, useApp } from '@/stores/app'
import { useNav } from '@/stores/nav'
import { bytes } from '@/features/widgets/live'
import type { AppInfo, Modules, Place, Settings } from '@/types'

const sections = { general: 'General', appearance: 'Appearance', themes: 'Themes', wallpaper: 'Wallpaper', widgets: 'Widgets and weather', dock: 'Dock', notifications: 'Notch and notifications', audio: 'Music and audio', performance: 'Performance', startup: 'Startup', privacy: 'Privacy', storage: 'Storage', backup: 'Backup and restore', about: 'About and updates' }
type Section = keyof typeof sections

export default function SettingsPage() {
  const { sub, go } = useNav()
  const s = useApp(a => a.settings)
  const at = (sub in sections ? sub : 'general') as Section
  const V = views[at]
  return (
    <div className="flex h-full">
      <nav aria-label="Settings" className="w-56 shrink-0 overflow-y-auto px-4 pb-6"><h1 className="display mb-3 px-3 text-2xl font-semibold">Settings</h1>{(Object.keys(sections) as Section[]).map(k => <button key={k} aria-current={k === at ? 'page' : undefined} onClick={() => go(`settings:${k}`)} className={cx('block h-8 w-full rounded-control px-3 text-left text-sm transition-colors', k === at ? 'bg-fill2' : 'text-muted hover:text-ink')}>{sections[k]}</button>)}</nav>
      <div key={at} className="min-w-0 flex-1 overflow-y-auto px-8 pt-1 pb-10"><div className="max-w-[640px]"><h2 className="mb-3 text-xl font-semibold">{sections[at]}</h2><V s={s} /></div></div>
    </div>
  )
}
type P = { s: Settings }
type Bools<T> = { [K in keyof T]: T[K] extends boolean ? K : never }[keyof T]
/** A switch bound straight to one settings field. */
function Sw<K extends keyof Settings>({ s, k, f, title, hint }: { s: Settings; k: K; f: Bools<Settings[K]>; title: string; hint?: string }) {
  return <Row title={title} hint={hint}><Toggle label={title} on={s[k][f as never] as boolean} onChange={v => patch({ [k]: { [f]: v } } as never)} /></Row>
}
const Go = ({ to, children }: { to: string; children: string }) => { const go = useNav(n => n.go); return <Button onClick={() => go(to)}>{children}</Button> }
const Mod = ({ s, m, title, hint }: { s: Settings; m: keyof Modules; title: string; hint?: string }) => <Sw s={s} k="modules" f={m} title={title} hint={hint} />

function Hotkey({ value, onDone }: { value: string; onDone: () => void }) {
  const [on, set] = useState(false)
  return <Button onBlur={() => set(false)} onClick={() => set(true)} className="min-w-40 tnum" onKeyDown={e => {
    if (!on) return
    e.preventDefault(); e.stopPropagation()
    if (e.key === 'Escape') return set(false)
    if (e.key === 'Backspace') { patch({ general: { launcher_hotkey: '' } }).then(onDone); return set(false) }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean)
    if (!mods.length) return toast('Include Ctrl, Alt or the Windows key', true)
    patch({ general: { launcher_hotkey: [...mods, e.code.replace(/^Key|^Digit/, '')].join('+') } }).then(onDone); set(false)
  }}>{on ? 'Press a shortcut' : value || 'None'}</Button>
}

function HotkeyRow({ value }: { value: string }) {
  const [problem, set] = useState<string | null>(null)
  const load = () => { call('hotkey_error').then(set, () => {}) }
  useEffect(load, [])
  return <Row title="Search shortcut" hint={problem ?? 'Opens search from anywhere. Press Backspace while recording to remove it.'}><Hotkey value={value} onDone={load} /></Row>
}

const views: Record<Section, (p: P) => React.ReactNode> = {
  general: ({ s }) => <><Group>
    <HotkeyRow value={s.general.launcher_hotkey} />
    <Sw s={s} k="general" f="close_to_tray" title="Keep running when I close the window" hint="Widgets, the dock and reminders only work while Tessera runs." />
    <Sw s={s} k="general" f="clock_24h" title="24-hour time" /><Sw s={s} k="general" f="week_starts_monday" title="Week starts on Monday" /></Group>
    <Group title="Modules"><Mod s={s} m="widgets" title="Widgets" /><Mod s={s} m="wallpaper" title="Wallpapers" hint="Turning this off restores the wallpaper you had before." /><Mod s={s} m="dock" title="Dock" /><Mod s={s} m="media" title="Music window" /><Mod s={s} m="overlay" title="Top bar" /><Mod s={s} m="clipboard" title="Clipboard history" /><Mod s={s} m="files" title="File search" /><Mod s={s} m="gaming" title="Gaming mode" /></Group></>,
  appearance: ({ s }) => <Group>
    <Row title="App colours"><Segmented label="App colours" value={s.appearance.mode} onChange={mode => patch({ appearance: { mode } })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'Match Windows' }]} /></Row>
    <Row title="Text and control size" wide><Slider label="Text and control size" min={80} max={140} step={5} value={Math.round(s.appearance.scale * 100)} format={v => `${v}%`} onChange={v => patch({ appearance: { scale: v / 100 } })} /></Row>
    <Sw s={s} k="appearance" f="reduce_motion" title="Reduce motion" hint="Removes animations in the app. Live wallpapers have their own speed setting." /><Row title="Accent and fonts" hint="These come from the active theme."><Go to="themes">Open Themes</Go></Row></Group>,
  themes: ({ s }) => <Group><Row title="Active theme" hint={useApp(a => a.theme).name}><Go to="themes">Change theme</Go></Row><Row title="Back to Midnight" hint="Resets colours and type only. Widgets, wallpaper and dock stay."><Button disabled={s.active_theme === 'midnight'} onClick={() => attempt(call('theme_apply', { id: 'midnight', parts: { colors: true, wallpaper: false, widgets: false, dock: false } }))}>Reset colours</Button></Row></Group>,
  wallpaper: ({ s }) => <Group><Mod s={s} m="wallpaper" title="Show wallpapers" /><Row title="Fit"><Select label="Fit" value={s.wallpaper.fit} onChange={fit => patch({ wallpaper: { fit } })} options={[{ value: 'cover', label: 'Fill' }, { value: 'contain', label: 'Fit' }, { value: 'stretch', label: 'Stretch' }]} /></Row><Sw s={s} k="wallpaper" f="muted" title="Mute video wallpapers" /><Sw s={s} k="wallpaper" f="shuffle" title="Shuffle playlists" />
    <Row title="My original wallpaper" hint="Turns Tessera’s wallpapers off and puts back what Windows had before."><Button onClick={() => attempt(call('restore_windows_wallpaper')).then(r => r !== undefined && toast(r ? 'Original wallpaper restored' : 'Wallpapers turned off. Windows’ own wallpaper was never changed.'))}>Restore</Button></Row><Row title="Library, playlists and schedule"><Go to="wallpapers">Open Wallpapers</Go></Row></Group>,
  widgets: ({ s }) => <><Group><Mod s={s} m="widgets" title="Show widgets" /><Sw s={s} k="widgets" f="locked" title="Lock all widgets" hint="Stops them being moved or resized by accident." /><Sw s={s} k="widgets" f="snap" title="Snap to edges, grid and each other" /><Row title="Snap distance" wide><Slider label="Snap distance" min={0} max={40} value={s.widgets.snap_distance} format={v => `${v} px`} onChange={snap_distance => patch({ widgets: { snap_distance } })} /></Row><Row title="Arrange widgets"><Go to="desktop">Open Desktop</Go></Row></Group><WeatherSettings s={s} /></>,
  dock: ({ s }) => <Group><Mod s={s} m="dock" title="Show the dock" /><Sw s={s} k="taskbar" f="hide" title="Hide the Windows taskbar" hint="Works while the dock is on. Turning it off or quitting Tessera brings the taskbar back." /><Sw s={s} k="dock" f="show_running" title="Mark running apps" /><Row title="Items, size, position and hiding"><Go to="dock">Open Dock</Go></Row></Group>,
  notifications: ({ s }) => { const o = s.overlay; const theme = useApp(a => a.theme); return <><Group><Mod s={s} m="overlay" title="Show the notch" hint="Hover over it to open it." />
    <Row title="Shape"><Segmented label="Shape" value={o.shape} onChange={shape => patch({ overlay: { shape } })} options={[{ value: 'notch', label: 'Notch' }, { value: 'pill', label: 'Floating' }]} /></Row>
    <Row title="Position"><Segmented label="Position" value={o.position} onChange={position => patch({ overlay: { position } })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} /></Row>
    <Row title="Notification time" wide><Slider label="Notification time" min={1} max={30} value={o.duration} format={v => `${v} s`} onChange={duration => patch({ overlay: { duration } })} /></Row>{o.shape === 'pill' && <Row title="Distance from top" wide><Slider label="Distance from top" min={0} max={80} value={o.margin} format={v => `${v} px`} onChange={margin => patch({ overlay: { margin } })} /></Row>}
    <Row title="Size" wide><Slider label="Notch size" min={80} max={140} step={5} value={Math.round(o.size * 100)} format={v => `${v}%`} onChange={v => patch({ overlay: { size: v / 100 } })} /></Row><Row title="Roundness" wide><Slider label="Roundness" min={0} max={32} value={o.radius} format={v => `${v} px`} onChange={radius => patch({ overlay: { radius } })} /></Row>
    <Row title="Colour"><span className="flex items-center gap-2">{o.background && <Button kind="ghost" onClick={() => patch({ overlay: { background: '' } })}>Use theme</Button>}<ColorInput label="Notch colour" value={o.background || theme.colors.base} onChange={background => patch({ overlay: { background } })} /></span></Row><Row title="Opacity" wide><Slider label="Opacity" min={20} max={100} value={Math.round(o.opacity * 100)} format={v => `${v}%`} onChange={v => patch({ overlay: { opacity: v / 100 } })} /></Row>
    <Row title="Your message" hint="Always shown in the notch." wide><LazyInput aria-label="Your message" maxLength={80} placeholder="None" value={o.message} onCommit={message => patch({ overlay: { message } })} /></Row></Group>
    <Group title="Show when closed"><Sw s={s} k="overlay" f="show_clock" title="Clock" /><Sw s={s} k="overlay" f="show_media" title="Music" /><Sw s={s} k="overlay" f="show_network" title="Network" /><Sw s={s} k="overlay" f="show_battery" title="Battery" /><Sw s={s} k="overlay" f="show_system" title="Processor and memory" /></Group>
    <Group title="Tabs when open"><Sw s={s} k="overlay" f="tab_music" title="Music tab" /><Sw s={s} k="overlay" f="tab_notices" title="Notifications tab" /><Sw s={s} k="overlay" f="tab_reminders" title="Reminders tab" /><Sw s={s} k="overlay" f="tab_clipboard" title="Clipboard tab" hint={s.modules.clipboard ? undefined : 'Appears once clipboard history is on in Settings, Privacy.'} /><Sw s={s} k="overlay" f="tab_controls" title="Quick controls tab" /></Group>
    <Group title="Notifications" action={<Button onClick={() => attempt(call('notice_test'))}>Send a test</Button>}><Sw s={s} k="overlay" f="reminders" title="Reminders and timers" /><Sw s={s} k="overlay" f="quiet" title="Do not disturb" hint="They still collect in the notch, but do not pop up." />
      <Row title="Notifications from other apps" hint="Windows asks for permission first. They are read on this PC only and never saved. Clicking one opens the app, or the exact chat for Discord. Windows still shows its own banners unless you turn on Do not disturb."><Toggle label="Notifications from other apps" on={o.windows_notifications} onChange={async v => { if (!v) return void patch({ overlay: { windows_notifications: false } }); const ok = await attempt(call('notifications_request')); if (ok === false) toast('Windows did not allow it. Check Privacy & security, Notifications.', true) }} /></Row>
      {o.windows_notifications && <><Sw s={s} k="overlay" f="calls" title="Calls" hint="Recognised from the wording of messages by apps like WhatsApp and Teams, so some may be missed." /><Sw s={s} k="overlay" f="messages" title="Messages" /><Sw s={s} k="overlay" f="email" title="Email" /><Sw s={s} k="overlay" f="other" title="Everything else" /><Sw s={s} k="overlay" f="hide_content" title="Hide what they say" /></>}</Group></> },
  audio: ({ s }) => <Group><Mod s={s} m="media" title="Show the music window" hint="Works with any player that Windows shows in its own volume panel." /><Row title="Size"><Segmented label="Size" value={s.media.mode} onChange={mode => patch({ media: { mode } })} options={[{ value: 'compact', label: 'Compact' }, { value: 'expanded', label: 'Expanded' }]} /></Row><Sw s={s} k="media" f="hide_when_idle" title="Hide when nothing is playing" /><Sw s={s} k="media" f="tint_from_artwork" title="Colour from album art" /><Row title="Opacity" wide><Slider label="Opacity" min={20} max={100} value={Math.round(s.media.opacity * 100)} format={v => `${v}%`} onChange={v => patch({ media: { opacity: v / 100 } })} /></Row><Sw s={s} k="media" f="show_lyrics" title="Show lyrics when expanded" /><Sw s={s} k="audio" f="scroll_on_media" title="Scroll over the music window to change volume" /><Row title="Volume step" wide><Slider label="Volume step" min={1} max={20} value={s.audio.step} format={v => `${v}%`} onChange={step => patch({ audio: { step } })} /></Row><Row title="Position"><Button onClick={() => patch({ media: { x: -1, y: -1 } })}>Move to default corner</Button></Row></Group>,
  performance: ({ s }) => <Group><Row title="Live wallpaper frame rate" hint="30 looks smooth for slow scenes. Lower it to save power." wide><Slider label="Live wallpaper frame rate" min={5} max={144} value={s.performance.wallpaper_fps} format={v => `${v} fps`} onChange={wallpaper_fps => patch({ performance: { wallpaper_fps } })} /></Row><Sw s={s} k="performance" f="pause_on_fullscreen" title="Pause wallpapers behind fullscreen apps" /><Sw s={s} k="performance" f="pause_on_battery" title="Pause wallpapers on battery" /><Row title="Update the System page every" wide><Slider label="Update the System page every" min={1} max={10} value={s.performance.sample_seconds} format={v => `${v} s`} onChange={sample_seconds => patch({ performance: { sample_seconds } })} /></Row><Row title="Gaming mode"><Go to="system">Open System</Go></Row></Group>,
  startup: ({ s }) => <Group><Sw s={s} k="startup" f="launch_at_login" title="Start Tessera when I sign in" /><Sw s={s} k="startup" f="start_minimized" title="Start in the tray" hint="Your desktop loads without opening this window." /></Group>,
  privacy: ({ s }) => <><p className="mb-4 max-w-[60ch] text-muted">Everything you make in Tessera stays on this PC. There is no account, tracking or usage reporting. The switches below cover every feature that reads personal activity or uses the internet. Only the update check starts on.</p>
    <Group title="Uses the internet"><Sw s={s} k="updates" f="auto_check" title="Update check" hint="Asks GitHub for the latest version. Nothing about you is added." /><Sw s={s} k="privacy" f="online_weather" title="Weather" hint="Sends the coordinates of the place you choose to your weather provider." /><Sw s={s} k="privacy" f="online_lyrics" title="Lyrics" hint="Sends the song title, artist, album and length to lrclib.net." /></Group>
    <Group title="Reads your activity"><Row title="Notifications from other apps" hint="Shown in the notch and never saved."><Go to="settings:notifications">{s.overlay.windows_notifications ? 'On' : 'Off'}</Go></Row><Mod s={s} m="clipboard" title="Clipboard history" hint="Saves text you copy, unencrypted, in Tessera’s folder. Skips items marked private." /><Row title="Keep" wide><Slider label="Clipboard items to keep" min={10} max={2000} step={10} value={s.privacy.clipboard_limit} format={v => `${v} items`} onChange={clipboard_limit => patch({ privacy: { clipboard_limit } })} /></Row><Mod s={s} m="files" title="File search" hint="Lists names in folders you pick. Never opens the files." /><Sw s={s} k="privacy" f="recent_files" title="Recent files" hint="Reads the list Windows already keeps." /></Group><ClearClips /></>,
  storage: () => <StorageSettings />, backup: () => <Backup />, about: () => <About />,
}

function ClearClips() {
  const [c, sure] = useConfirm()
  return <><Button kind="danger" onClick={() => sure('Delete all clipboard history?', 'This includes pinned items and cannot be undone.', 'Delete history', () => attempt(call('clips_clear', { pinnedToo: true }), 'Clipboard history deleted'))}>Delete clipboard history</Button>{c}</>
}

function WeatherSettings({ s }: P) {
  const w = s.weather
  const [q, setQ] = useState(''), [hits, set] = useState<Place[]>([]), [msg, setMsg] = useState(''), [key, setKey] = useState(''), [has, setHas] = useState(false)
  useEffect(() => { call('secret_exists', { name: 'openweathermap' }).then(setHas, () => {}) }, [])
  const find = () => { setMsg('Searching'); call('weather_places', { query: q }).then(p => { set(p); setMsg(p.length ? '' : 'No places found') }, e => setMsg(errorText(e))) }
  return <Group title="Weather"><Sw s={s} k="privacy" f="online_weather" title="Get weather online" hint="Sends only the coordinates of the place below." />{s.privacy.online_weather && <>
    <div className="py-3"><Row title="Place" hint={w.place || 'Not set'} wide><Input aria-label="Find a place" placeholder="Find a place" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && find()} /><Button onClick={find}>Find</Button></Row>{msg && <p className="text-sm text-muted">{msg}</p>}{hits.map((p, i) => <button key={i} className="block w-full rounded-control px-3 py-2 text-left hover:bg-fill2" onClick={() => { patch({ weather: { place: p.name, lat: p.lat, lon: p.lon } }); set([]); setQ('') }}>{p.name} <span className="text-sm text-muted">{p.region}</span></button>)}</div>
    <Row title="Units"><Segmented label="Units" value={w.units} onChange={units => patch({ weather: { units } })} options={[{ value: 'metric', label: '°C, km/h' }, { value: 'imperial', label: '°F, mph' }]} /></Row>
    <Row title="Provider" hint={w.provider === 'open-meteo' ? 'Free, no key needed.' : 'Needs your own free API key.'}><Select label="Provider" value={w.provider} onChange={provider => patch({ weather: { provider } })} options={[{ value: 'open-meteo', label: 'Open-Meteo' }, { value: 'openweathermap', label: 'OpenWeatherMap' }]} /></Row>
    {w.provider === 'openweathermap' && <Row title="API key" hint={has ? 'A key is saved. Only your Windows account can decrypt it.' : 'Encrypted with your Windows account.'} wide><Input type="password" aria-label="API key" autoComplete="off" placeholder={has ? 'Replace key' : 'Paste key'} value={key} onChange={e => setKey(e.target.value)} /><Button onClick={async () => { if ((await attempt(call('secret_set', { name: 'openweathermap', value: key || null }), key ? 'Key saved' : 'Key removed')) !== undefined) { setHas(!!key); setKey('') } }}>{key || !has ? 'Save' : 'Remove'}</Button></Row>}</>}</Group>
}

function useInfo() { const [i, set] = useState<AppInfo>(); const load = () => call('app_info').then(set, () => {}); useEffect(() => { load() }, []); useEvent('modules', load); return i }

function StorageSettings() {
  const i = useInfo()
  const [c, sure] = useConfirm()
  return <><Group><Row title="Tessera uses" hint="Settings, wallpapers, canvas images and icons."><span className="tnum">{i ? bytes(i.data_size) : ''}</span></Row><Row title="Data folder" hint={<span className="break-all select-text">{i?.data_dir}</span>}><Button onClick={() => attempt(call('open_data_folder'))}>Open folder</Button></Row></Group>
    <Group title="Reset"><Row title="All settings" hint="Returns every setting to its default. Your widgets, themes, notes and files stay."><Button kind="danger" onClick={() => sure('Reset all settings?', 'Your content is kept, but every setting goes back to its default.', 'Reset settings', () => attempt(call('settings_reset'), 'Settings reset'))}>Reset settings</Button></Row><Row title="Prepare to uninstall" hint="Restores your original wallpaper and removes Tessera from startup."><Button onClick={() => attempt(call('uninstall_cleanup'), 'Ready to uninstall')}>Clean up</Button></Row></Group>{c}</>
}

const BAK = { name: 'Tessera backup', extensions: ['tessera-backup'] }
function Backup() {
  const [c, sure] = useConfirm()
  return <Group><Row title="Back up" hint="Saves settings, layouts, themes, tasks, notes and habits to one file. Wallpaper files, clipboard history and API keys are not included."><Button kind="primary" onClick={async () => { const path = await pickSave(`Tessera ${new Date().toISOString().slice(0, 10)}.tessera-backup`, BAK); if (path) attempt(call('backup_create', { path }), 'Backup saved') }}>Create backup</Button></Row>
    <Row title="Restore" hint="Replaces what you have now, then restarts Tessera."><Button onClick={async () => { const path = await pickFile(BAK); if (path) sure('Restore this backup?', 'Your current settings, layouts, tasks and notes will be replaced. Create a backup first if you may want them again.', 'Restore and restart', () => attempt(call('backup_restore', { path }))) }}>Choose backup</Button></Row>{c}</Group>
}

function Updates() {
  const on = useApp(a => a.settings.updates.auto_check)
  const u = useUpdate()
  const status = !u ? '' : !u.configured ? 'This build can’t update itself. Install the version from GitHub.' : u.checking ? 'Checking' : u.version ? `Version ${u.version} is available` : u.error ?? (u.checked ? `You have the latest version. Checked ${new Date(u.checked).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.` : 'Not checked yet')
  return <Group title="Updates"><Row title="Tessera updates" hint={status}><Button disabled={!u?.configured || u.checking} onClick={() => call('update_check').catch(() => {})}>{u?.version ? 'See what’s new' : 'Check now'}</Button></Row>
    <Row title="Check automatically" hint="Asks GitHub when Tessera starts and once a day. Nothing installs until you say so."><Toggle label="Check automatically" on={on} onChange={auto_check => patch({ updates: { auto_check } })} /></Row></Group>
}

function About() {
  const [doc, setDoc] = useState<LegalDoc | null>(null)
  const i = useInfo()
  const names: Record<string, string> = { windows: 'Desktop windows', events: 'System events', reminders: 'Reminders', wallpaper: 'Wallpaper rotation', media: 'Music', notifications: 'Notifications', gaming: 'Gaming mode', dock: 'Dock position', taskbar: 'Taskbar', files: 'File search' }
  const bad = i?.modules.some(m => m.state === 'failed') || Object.keys(i?.window_errors ?? {}).length > 0
  return <><div className="mb-6 flex items-center gap-4"><Mark size={44} /><div><p className="display text-xl font-semibold">Tessera</p><p className="text-muted">Version {i?.version}</p></div></div>
    <Updates />
    <Group title="Legal"><Row title="Terms of use"><Button onClick={() => setDoc('terms')}>Read</Button></Row><Row title="Privacy"><Button onClick={() => setDoc('privacy')}>Read</Button></Row><Row title="Open-source licences" hint="In THIRD-PARTY-NOTICES.txt, next to Tessera.exe." /></Group><LegalDialog doc={doc} onClose={() => setDoc(null)} />
    <Group title="Background modules" action={bad ? <Button onClick={() => call('module_restart')}>Restart failed modules</Button> : undefined}>{i?.modules.map(m => <Row key={m.name} title={names[m.name] ?? m.name} hint={m.error ?? undefined}><span className={cx('text-sm', m.state === 'failed' ? 'text-bad' : 'text-muted')}>{{ running: 'Running', stopped: 'Off', restarting: 'Restarting', failed: 'Failed' }[m.state]}</span></Row>)}{Object.entries(i?.window_errors ?? {}).map(([k, e]) => <Row key={k} title={`Window ${k}`} hint={e}><span className="text-sm text-bad">Failed</span></Row>)}</Group></>
}
