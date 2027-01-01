import { CalendarClock, ListVideo, Pause, Play, Plus, Trash2, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, ColorInput, cx, Empty, IconButton, Input, Modal, Row, Segmented, Select, Slider, Toggle, useConfirm } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { call, errorText } from '@/services/ipc'
import { MEDIA, pickFiles, useFileDrop } from '@/services/pick'
import { attempt, patch, toast, useApp } from '@/stores/app'
import { SourceThumb } from '@/features/themes/ThemeThumb'
import { scenes } from '@/features/wallpaper/scenes'
import type { LibraryItem, Playlist, Schedule, Source } from '@/types'

const same = (a?: Source, b?: Source) => !!a && !!b && a.type === b.type && (a.type === 'scene' ? a.scene === (b as typeof a).scene : a.type === 'library' ? a.id === (b as typeof a).id : true)
export const sourceName = (s: Source, lib: LibraryItem[]) => (s.type === 'none' ? 'Windows wallpaper' : s.type === 'scene' ? scenes[s.scene]?.name ?? 'Scene' : lib.find(l => l.id === s.id)?.name ?? 'Missing file')
const sceneSource = (id: string, colors?: string[]): Source => ({ type: 'scene', scene: id, speed: 0.6, colors: colors ?? [...scenes[id].defaults] })

export default function WallpapersPage() {
  const { monitors, wallpapers, settings, playback, theme } = useApp()
  const [target, setTarget] = useState('')
  const [lib, setLib] = useState<LibraryItem[]>([])
  const [lists, setLists] = useState<Playlist[]>([])
  const [plans, setPlans] = useState<Schedule[]>([])
  const [dialog, setDialog] = useState<'lists' | 'plans' | null>(null)
  const [busy, setBusy] = useState(0)
  const [confirm, sure] = useConfirm()
  const load = () => { call('wallpapers_list').then(setLib); call('playlists_list').then(setLists); call('schedules_list').then(setPlans) }
  useEffect(() => { attempt(Promise.all([call('wallpapers_list').then(setLib), call('playlists_list').then(setLists), call('schedules_list').then(setPlans)])) }, [])

  const entry = wallpapers.monitors[target]
  const current = entry ?? wallpapers.monitors['']
  const src = current?.source
  const assign = async (source: Source, playlist: string | null = null) => {
    if (!settings.modules.wallpaper && !(await patch({ modules: { wallpaper: true } }))) return
    await attempt(call('wallpaper_assign', { monitor: target, assignment: { source, playlist } }))
  }
  const bring = async (paths: string[]) => {
    setBusy(paths.length)
    let ok = 0, last = ''
    for (const path of paths) { try { await call('wallpaper_import', { path }); ok++ } catch (e) { last = errorText(e) } setBusy(b => b - 1) }
    if (ok) toast(ok === 1 ? 'Wallpaper added' : `${ok} wallpapers added`)
    if (last) toast(last, true)
    setBusy(0); load()
  }
  const over = useFileDrop(p => bring(p))
  const tile = (s: Source, name: string, extra?: React.ReactNode) => (
    <div key={name + JSON.stringify(s)} className="group relative">
      <button onClick={() => assign(s)} aria-pressed={same(src, s)} className={cx('block w-full overflow-hidden rounded-[10px] ring-2 ring-offset-2 ring-offset-panel transition-shadow', same(src, s) ? 'ring-accent' : 'ring-transparent hover:ring-line')}><SourceThumb source={s} library={lib} className="aspect-video w-full" /></button>
      <div className="mt-2 flex h-6 items-center justify-between gap-2 text-sm"><span className="truncate">{name}</span>{extra}</div>
    </div>
  )
  return (
    <Page title="Wallpapers"
      actions={<>
        <Button icon={playback.paused ? <Play /> : <Pause />} title={playback.reason && playback.reason !== 'user' ? `Paused automatically: ${playback.reason}` : undefined} onClick={() => attempt(call('playback_toggle', { paused: playback.reason !== 'user' }))}>{playback.reason === 'user' ? 'Resume' : 'Pause'}</Button>
        <Button icon={<ListVideo />} onClick={() => setDialog('lists')}>Playlists</Button>
        <Button icon={<CalendarClock />} onClick={() => setDialog('plans')}>Schedule</Button>
        <Button kind="primary" icon={<Upload />} disabled={!!busy} onClick={async () => { const p = await pickFiles(MEDIA); if (p.length) bring(p) }}>{busy ? `Importing ${busy}` : 'Import'}</Button>
      </>}
      panel={<div>
        <h2 className="mb-2 text-lg font-semibold">Showing now</h2>
        {monitors.length > 1 && <div className="mb-3"><Segmented label="Apply to" value={target} onChange={setTarget} options={[{ value: '', label: 'All' }, ...monitors.map(m => ({ value: m.id, label: String(m.number) }))]} />{target && <p className="mt-2 text-sm text-muted">{entry ? <>This display has its own wallpaper. <button className="text-accent underline-offset-2 hover:underline" onClick={() => attempt(call('wallpaper_assign', { monitor: target, assignment: null }))}>Use the shared one</button></> : 'This display uses the shared wallpaper. Pick one to change only this display.'}</p>}</div>}
        {src && <div className="overflow-hidden rounded-[10px]"><SourceThumb source={src} library={lib} className="aspect-video w-full" /></div>}
        <p className="mt-2 font-medium">{src ? sourceName(src, lib) : 'Windows wallpaper'}</p>
        {current?.playlist && <p className="text-sm text-muted">From playlist {lists.find(l => l.id === current.playlist)?.name}</p>}
        {src?.type === 'scene' && <SceneOptions key={target + src.scene} s={src} themeColors={[theme.colors.base, theme.colors.surface, theme.colors.accent, theme.colors.accent2]} onChange={s => assign(s)} />}
        <div className="mt-4 border-t border-line pt-2">
          <Row title="Show wallpapers"><Toggle label="Show wallpapers" on={settings.modules.wallpaper} onChange={v => patch({ modules: { wallpaper: v } })} /></Row>
          <Row title="Fit"><Select label="Fit" value={settings.wallpaper.fit} onChange={v => patch({ wallpaper: { fit: v } })} options={[{ value: 'cover', label: 'Fill' }, { value: 'contain', label: 'Fit' }, { value: 'stretch', label: 'Stretch' }]} /></Row>
          <Row title="Mute video"><Toggle label="Mute video" on={settings.wallpaper.muted} onChange={v => patch({ wallpaper: { muted: v } })} /></Row>
        </div>
      </div>}>
      <div className={cx('rounded-card transition-shadow', over && 'ring-2 ring-accent')}>
        <h2 className="mb-3 text-lg font-semibold">Live scenes</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-5 gap-y-4">{Object.entries(scenes).map(([id, s]) => tile(src?.type === 'scene' && src.scene === id ? src : sceneSource(id), s.name))}</div>
        <h2 className="mt-8 mb-3 text-lg font-semibold">Your library</h2>
        {!lib.length ? <Empty icon={<Upload />} title="Drop images or videos here">PNG, JPEG, WebP, BMP, GIF, MP4 and WebM. Files are copied into Tessera, so moving the originals breaks nothing.</Empty>
          : <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-5 gap-y-4">{lib.map(i => tile({ type: 'library', id: i.id }, i.name, <IconButton label={`Delete ${i.name}`} className="!size-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => sure('Delete wallpaper?', `“${i.name}” is removed from Tessera. Your original file is not touched.`, 'Delete wallpaper', () => attempt(call('wallpaper_delete', { id: i.id })).then(load))}><Trash2 /></IconButton>))}</div>}
      </div>
      <Playlists open={dialog === 'lists'} onClose={() => setDialog(null)} {...{ lists, lib, load }} onUse={p => p.items[0] && assign(p.items[0], p.id)} />
      <Schedules open={dialog === 'plans'} onClose={() => setDialog(null)} {...{ plans, lib, load }} />
      {confirm}
    </Page>
  )
}

function SceneOptions({ s, onChange, themeColors }: { s: Source & { type: 'scene' }; onChange: (s: Source) => void; themeColors: string[] }) {
  const colors = s.colors.length ? s.colors : [...scenes[s.scene].defaults]
  const names = ['Background', 'Second', 'Third', 'Fourth']
  return (
    <div className="mt-3">
      <p className="mb-1 text-sm text-muted">Speed</p><Slider label="Speed" min={0} max={2} step={0.1} value={s.speed} format={v => (v ? `${v.toFixed(1)}×` : 'Still')} onChange={speed => onChange({ ...s, speed })} />
      <p className="mt-2 mb-1.5 text-sm text-muted">Colours</p>
      <div className="flex gap-2">{names.map((n, i) => <ColorInput key={n} label={n} value={colors[i] ?? scenes[s.scene].defaults[i]} onChange={c => { const next = names.map((_, k) => colors[k] ?? scenes[s.scene].defaults[k]); next[i] = c; onChange({ ...s, colors: next }) }} />)}</div>
      <div className="mt-2 flex gap-2"><Button onClick={() => onChange({ ...s, colors: themeColors })}>Use theme colours</Button><Button kind="ghost" onClick={() => onChange({ ...s, colors: [...scenes[s.scene].defaults] })}>Reset</Button></div>
    </div>
  )
}

const allSources = (lib: LibraryItem[]): Source[] => [...Object.keys(scenes).map(k => sceneSource(k)), ...lib.map(l => ({ type: 'library' as const, id: l.id }))]

function Playlists({ open, onClose, lists, lib, load, onUse }: { open: boolean; onClose: () => void; lists: Playlist[]; lib: LibraryItem[]; load: () => void; onUse: (p: Playlist) => void }) {
  const shuffle = useApp(s => s.settings.wallpaper.shuffle)
  const [edit, setEdit] = useState<Playlist | null>(null)
  const save = async () => { if (edit && (await attempt(call('playlist_save', { playlist: { ...edit, name: edit.name.trim() || 'Playlist' } }), 'Playlist saved')) !== undefined) { setEdit(null); load() } }
  return (
    <Modal open={open} onClose={onClose} title={edit ? 'Edit playlist' : 'Playlists'} width={660} footer={edit ? <><Button onClick={() => setEdit(null)}>Back</Button><Button kind="primary" disabled={edit.items.length < 2} onClick={save}>Save playlist</Button></> : <Button kind="primary" icon={<Plus />} onClick={() => setEdit({ id: crypto.randomUUID(), name: '', items: [], minutes: 30 })}>New playlist</Button>}>
      {edit ? <>
        <div className="mb-4 flex items-center gap-3"><Input aria-label="Playlist name" placeholder="Name" value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /><span className="shrink-0 text-sm text-muted">Change every</span><Select label="Change every" value={String(edit.minutes)} onChange={m => setEdit({ ...edit, minutes: +m })} options={[[1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, 'hour'], [180, '3 hours'], [1440, 'day']].map(([v, l]) => ({ value: String(v), label: String(l) }))} /></div>
        <p className="mb-2 text-sm text-muted">Choose at least two. They play in the order you pick them.</p>
        <div className="grid grid-cols-4 gap-3">{allSources(lib).map(s => { const n = edit.items.findIndex(i => same(i, s)); return <button key={JSON.stringify(s)} aria-pressed={n >= 0} onClick={() => setEdit({ ...edit, items: n >= 0 ? edit.items.filter((_, i) => i !== n) : [...edit.items, s] })} className="relative text-left"><SourceThumb source={s} library={lib} className={cx('aspect-video w-full rounded-control', n >= 0 && 'ring-2 ring-accent')} />{n >= 0 && <span className="absolute top-1.5 left-1.5 grid size-5 place-items-center rounded-full bg-accent text-xs text-on-accent tnum">{n + 1}</span>}<span className="mt-1 block truncate text-xs text-muted">{sourceName(s, lib)}</span></button> })}</div>
      </> : <>
        <Row title="Shuffle"><Toggle label="Shuffle" on={shuffle} onChange={v => patch({ wallpaper: { shuffle: v } })} /></Row>
        {!lists.length && <Empty title="No playlists yet">A playlist rotates wallpapers on a timer.</Empty>}
        {lists.map(p => <div key={p.id} className="flex items-center gap-2 border-t border-line py-2.5"><div className="mr-auto min-w-0"><p className="truncate">{p.name}</p><p className="text-sm text-muted">{p.items.length} wallpapers, every {p.minutes} min</p></div><Button onClick={() => { onUse(p); onClose() }}>Play</Button><Button onClick={() => setEdit(p)}>Edit</Button><IconButton label={`Delete ${p.name}`} onClick={() => attempt(call('playlist_delete', { id: p.id }), 'Playlist deleted').then(load)}><Trash2 /></IconButton></div>)}
      </>}
    </Modal>
  )
}

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
function Schedules({ open, onClose, plans, lib, load }: { open: boolean; onClose: () => void; plans: Schedule[]; lib: LibraryItem[]; load: () => void }) {
  const monitors = useApp(s => s.monitors)
  const save = (s: Schedule) => attempt(call('schedule_save', { schedule: s })).then(load)
  const sources = allSources(lib)
  return (
    <Modal open={open} onClose={onClose} title="Schedule" width={660} footer={<Button kind="primary" icon={<Plus />} onClick={() => save({ id: crypto.randomUUID(), time: '20:00', days: [], monitor: '', source: sceneSource('drift'), enabled: true })}>Add time</Button>}>
      <p className="mb-2 text-sm text-muted">Switch wallpaper at set times, for example something darker in the evening.</p>
      {!plans.length && <Empty title="Nothing scheduled" />}
      {[...plans].sort((a, b) => a.time.localeCompare(b.time)).map(s => (
        <div key={s.id} className={cx('flex items-center gap-3 border-t border-line py-3', !s.enabled && 'opacity-55')}>
          <SourceThumb source={s.source} library={lib} className="aspect-video w-20 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><Input type="time" aria-label="Time" className="!w-28 tnum" defaultValue={s.time} onBlur={e => e.target.value && e.target.value !== s.time && save({ ...s, time: e.target.value })} />
              <Select label="Wallpaper" className="min-w-0 flex-1" value={String(sources.findIndex(x => same(x, s.source)))} onChange={i => save({ ...s, source: sources[+i] })} options={sources.map((x, i) => ({ value: String(i), label: sourceName(x, lib) }))} />
              {monitors.length > 1 && <Select label="Display" value={s.monitor} onChange={m => save({ ...s, monitor: m })} options={[{ value: '', label: 'All displays' }, ...monitors.map(m => ({ value: m.id, label: `Display ${m.number}` }))]} />}</div>
            <div className="mt-2 flex gap-1">{DAYS.map((d, i) => { const on = !s.days.length || s.days.includes(i + 1); return <button key={d} aria-pressed={on} onClick={() => { const now = s.days.length ? s.days : [1, 2, 3, 4, 5, 6, 7]; const next = on ? now.filter(x => x !== i + 1) : [...now, i + 1]; if (next.length) save({ ...s, days: next.length === 7 ? [] : next }) }} className={cx('h-6 w-8 rounded-md text-xs', on ? 'bg-accent text-on-accent' : 'bg-fill text-muted')}>{d}</button> })}</div>
          </div>
          <Toggle label="Enabled" on={s.enabled} onChange={enabled => save({ ...s, enabled })} /><IconButton label="Delete" onClick={() => attempt(call('schedule_delete', { id: s.id })).then(load)}><Trash2 /></IconButton>
        </div>
      ))}
    </Modal>
  )
}
