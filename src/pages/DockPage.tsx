import { Reorder } from 'framer-motion'
import { AppWindow, FilePlus2, GripVertical, ImagePlus, Link, Minus, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, ColorInput, Empty, IconButton, Input, LazyInput, Modal, Segmented, Select, Slider, Toggle, useNamePrompt } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { call } from '@/services/ipc'
import { IMAGES, pickFile, pickFiles, useFileDrop } from '@/services/pick'
import { attempt, patch, useApp } from '@/stores/app'
import { DockBar, entries, ItemIcon } from '@/features/dock/DockBar'
import { SourceThumb } from '@/features/themes/ThemeThumb'
import { rank } from '@/features/palette/PaletteView'
import type { AppEntry, DockItem, DockLayout } from '@/types'

const px = (v: number) => `${v} px`
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="py-2"><div className="mb-1 text-sm text-muted">{label}</div>{children}</div>
const L = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex min-h-10 items-center justify-between gap-3 text-sm">{label}{children}</div>

export default function DockPage() {
  const { dock, settings, theme, monitors } = useApp()
  const cfg = settings.dock
  const [items, setItems] = useState(dock)
  const [dialog, setDialog] = useState<'apps' | 'link' | 'layouts' | null>(null)
  useEffect(() => setItems(dock), [dock])
  const set = (d: Partial<typeof cfg>) => patch({ dock: d })
  const store = (next: DockItem[]) => { setItems(next); attempt(call('dock_set', { items: next })).then(r => { if (r === undefined) setItems(useApp.getState().dock) }) }
  const addPaths = async (paths: string[]) => { for (const path of paths) await attempt(call('dock_add_path', { path })) }
  const over = useFileDrop(addPaths)
  const side = cfg.position === 'left' || cfg.position === 'right'
  return (
    <Page title="Dock"
      actions={<><Button icon={<Save />} onClick={() => setDialog('layouts')}>Layouts</Button><Button icon={<FilePlus2 />} onClick={async () => addPaths(await pickFiles())}>Add file</Button><Button icon={<Link />} onClick={() => setDialog('link')}>Add link</Button><Button kind="primary" icon={<Plus />} onClick={() => setDialog('apps')}>Add app</Button></>}
      panel={<div>
        <h2 className="mb-2 text-lg font-semibold">Appearance</h2>
        <L label="Show the dock"><Toggle label="Show the dock" on={settings.modules.dock} onChange={v => patch({ modules: { dock: v } })} /></L>
        <F label="When windows need the space"><Select label="When windows need the space" className="w-full" value={cfg.layer} onChange={layer => set({ layer })} options={[{ value: 'dodge', label: 'Slide away, return at the edge' }, { value: 'desktop', label: 'Stay behind windows' }, { value: 'top', label: 'Stay on top' }]} /></F>
        <div className="my-3 border-y border-line py-3"><TaskbarOptions /></div>
        <F label="Position"><Segmented label="Position" value={cfg.position} onChange={position => set({ position })} options={['bottom', 'top', 'left', 'right'].map(v => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))} /></F>
        {monitors.length > 1 && <F label="Display"><Select label="Display" className="w-full" value={cfg.monitor} onChange={monitor => set({ monitor })} options={[{ value: '', label: 'Main display' }, ...monitors.map(m => ({ value: m.id, label: `Display ${m.number}` }))]} /></F>}
        <F label="Icon size"><Slider label="Icon size" min={24} max={96} value={cfg.icon_size} format={px} onChange={icon_size => set({ icon_size })} /></F>
        <F label="Magnification"><Slider label="Magnification" min={1} max={2.2} step={0.05} value={cfg.magnification} format={v => (v === 1 ? 'Off' : `${v.toFixed(2)}×`)} onChange={magnification => set({ magnification })} /></F>
        <F label="Spacing"><Slider label="Spacing" min={0} max={32} value={cfg.gap} format={px} onChange={gap => set({ gap })} /></F>
        <F label="Distance from edge"><Slider label="Distance from edge" min={0} max={64} value={cfg.margin} format={px} onChange={margin => set({ margin })} /></F>
        <F label="Corner radius"><Slider label="Corner radius" min={0} max={48} value={cfg.radius} format={px} onChange={radius => set({ radius })} /></F>
        <F label="Background opacity"><Slider label="Background opacity" min={0} max={100} value={Math.round(cfg.opacity * 100)} format={v => `${v}%`} onChange={v => set({ opacity: v / 100 })} /></F>
        <L label="Background colour"><span className="flex items-center gap-2">{cfg.background && <Button kind="ghost" onClick={() => set({ background: '' })}>Use theme</Button>}<ColorInput label="Background colour" value={cfg.background || theme.colors.surface} onChange={background => set({ background })} /></span></L>
        <L label="Glass highlights"><Toggle label="Glass highlights" on={cfg.blur} onChange={blur => set({ blur })} /></L>
        <L label="Hide until I reach the edge"><Toggle label="Hide until I reach the edge" on={cfg.auto_hide} onChange={auto_hide => set({ auto_hide })} /></L>
        <L label="Mark running apps"><Toggle label="Mark running apps" on={cfg.show_running} onChange={show_running => set({ show_running })} /></L>
        <L label="Show apps that aren’t pinned"><Toggle label="Show apps that aren’t pinned" on={cfg.show_windows} onChange={show_windows => set({ show_windows })} /></L>
      </div>}>
      <div className={`relative flex h-52 overflow-hidden rounded-card ${over ? 'ring-2 ring-accent' : ''}`} style={{ alignItems: cfg.position === 'top' ? 'flex-start' : cfg.position === 'bottom' ? 'flex-end' : 'center', justifyContent: cfg.position === 'left' ? 'flex-start' : cfg.position === 'right' ? 'flex-end' : 'center', padding: 14 }}>
        <SourceThumb source={theme.wallpaper} className="absolute inset-0 size-full" />
        <div className="relative" style={side ? { zoom: Math.min(1, 180 / ((cfg.icon_size + cfg.gap) * Math.max(items.length, 1) + 16)) } : { zoom: Math.min(1, 560 / ((cfg.icon_size + cfg.gap) * Math.max(items.length, 1) + 16)) }}>{items.length ? <DockBar list={entries(items, [], false)} cfg={cfg} theme={theme} /> : <p className="rounded-card bg-panel px-4 py-2 text-sm">Your dock is empty</p>}</div>
      </div>
      <div className="mt-6 mb-1 flex items-center justify-between"><h2 className="text-lg font-semibold">Items</h2><Button kind="ghost" icon={<Minus />} onClick={() => store([...items, { id: crypto.randomUUID(), name: 'Separator', kind: 'separator', target: '', icon: null }])}>Add separator</Button></div>
      {!items.length && <Empty icon={<AppWindow />} title="Add the apps you open most">Choose from your installed apps, or drop programs, files and folders here.</Empty>}
      <Reorder.Group axis="y" values={items} onReorder={setItems} className="flex flex-col">
        {items.map(i => (
          <Reorder.Item key={i.id} value={i} onDragEnd={() => store(items)} className="flex h-12 items-center gap-3 rounded-control bg-panel px-2 hover:bg-fill">
            <GripVertical className="size-4 cursor-grab text-muted" />
            {i.kind === 'separator' ? <span className="flex-1 text-sm text-muted">Separator</span> : <>
              <ItemIcon item={i} size={28} /><LazyInput aria-label="Name" value={i.name} className="!w-52 !bg-transparent hover:!bg-fill" onCommit={name => name.trim() && store(items.map(x => (x.id === i.id ? { ...x, name: name.trim() } : x)))} /><span className="min-w-0 flex-1 truncate text-sm text-muted">{i.kind === 'app' ? 'Installed app' : i.target}</span>
              <IconButton label={`Change icon for ${i.name}`} onClick={async () => { const path = await pickFile(IMAGES); if (path) attempt(call('dock_set_icon', { id: i.id, path })) }}><ImagePlus /></IconButton></>}
            <IconButton label={`Remove ${i.name}`} onClick={() => store(items.filter(x => x.id !== i.id))}><Trash2 /></IconButton>
          </Reorder.Item>
        ))}
      </Reorder.Group>
      <AddApps open={dialog === 'apps'} onClose={() => setDialog(null)} have={items} />
      <AddLink open={dialog === 'link'} onClose={() => setDialog(null)} onAdd={(name, target) => store([...items, { id: crypto.randomUUID(), name, kind: 'url', target, icon: null }])} />
      <DockLayouts open={dialog === 'layouts'} onClose={() => setDialog(null)} />
    </Page>
  )
}

function TaskbarOptions() {
  const { taskbar: t, dock } = useApp(s => s.settings)
  const turn = (hide: boolean) => patch({ taskbar: { hide }, ...(hide ? { modules: { dock: true }, dock: { show_windows: true, ...(dock.layer === 'desktop' ? { layer: 'dodge' } : {}) } } : {}) })
  return <>
    <h3 className="font-semibold">Windows taskbar</h3>
    <L label="Replace it with the dock"><Toggle label="Replace the taskbar with the dock" on={t.hide} onChange={turn} /></L>
    <p className="text-sm text-muted">Hides the taskbar on every display. It comes back when you turn this off or quit Tessera.</p>
    {t.hide && <>
      <L label="Start button"><Toggle label="Start button" on={t.start} onChange={start => patch({ taskbar: { start } })} /></L>
      <L label="Clock"><Toggle label="Clock" on={t.clock} onChange={clock => patch({ taskbar: { clock } })} /></L>
      <L label="Network and battery"><Toggle label="Network and battery" on={t.status} onChange={status => patch({ taskbar: { status } })} /></L>
      <p className="text-sm text-muted">Tray icons can’t be moved into the dock. The arrow beside the clock brings the real taskbar back for a few seconds.</p></>}
  </>
}

function AddApps({ open, onClose, have }: { open: boolean; onClose: () => void; have: DockItem[] }) {
  const [apps, set] = useState<AppEntry[]>()
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { if (open) call('apps_list').then(a => { set(a); setErr('') }, e => setErr(String(e))) }, [open])
  const list = useMemo(() => (apps ?? []).map(a => ({ a, r: rank(a.name, q) })).filter(x => x.r !== undefined).sort((x, y) => x.r! - y.r!).slice(0, 200), [apps, q])
  return (
    <Modal open={open} onClose={onClose} title="Add an app"><Input autoFocus placeholder="Search your apps" aria-label="Search your apps" value={q} onChange={e => setQ(e.target.value)} />
      <div className="mt-3 h-80 overflow-y-auto">{err ? <Empty title="The app list could not be read">{err}</Empty> : !apps && <p className="p-3 text-sm text-muted">Reading your apps</p>}
        {list.map(({ a }) => { const on = have.some(i => i.target === a.id); return <div key={a.id} className="flex h-10 items-center justify-between rounded-control px-3 hover:bg-fill"><span className="truncate">{a.name}</span>{on ? <span className="text-sm text-muted">In dock</span> : <Button onClick={() => attempt(call('dock_add_app', { id: a.id, name: a.name }))}>Add</Button>}</div> })}</div>
    </Modal>
  )
}
function AddLink({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (n: string, u: string) => void }) {
  const [n, setN] = useState(''), [u, setU] = useState('')
  const url = /^https?:\/\//i.test(u) ? u : u && `https://${u}`
  const ok = URL.canParse(url) && url.includes('.')
  return <Modal open={open} onClose={onClose} title="Add a link" width={420} footer={<Button kind="primary" disabled={!ok} onClick={() => { onAdd(n.trim() || new URL(url).hostname.replace(/^www\./, ''), url); setN(''); setU(''); onClose() }}>Add link</Button>}><div className="flex flex-col gap-2"><Input autoFocus aria-label="Address" placeholder="example.com" value={u} onChange={e => setU(e.target.value.trim())} /><Input aria-label="Name" placeholder="Name (optional)" value={n} onChange={e => setN(e.target.value)} /></div></Modal>
}
function DockLayouts({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, set] = useState<DockLayout[]>([])
  const [prompt, ask] = useNamePrompt()
  const load = () => attempt(call('dock_layouts_list')).then(l => l && set(l))
  useEffect(() => { if (open) load() }, [open])
  return <><Modal open={open} onClose={onClose} title="Dock layouts" footer={<Button kind="primary" onClick={() => ask('Save this dock', 'Save dock', name => attempt(call('dock_layout_save', { name }), 'Dock saved').then(load))}>Save current dock</Button>}>
    {!items.length && <Empty title="No saved docks">Keep separate docks for work and play. Each one remembers its items and its look.</Empty>}
    {items.map(l => <div key={l.id} className="flex items-center gap-2 border-b border-line py-2 last:border-0"><span className="min-w-0 flex-1 truncate">{l.name} <span className="text-sm text-muted">{l.items.length} items</span></span><Button onClick={() => attempt(call('dock_layout_load', { id: l.id }), `Loaded ${l.name}`).then(onClose)}>Load</Button><IconButton label={`Delete ${l.name}`} onClick={() => attempt(call('dock_layout_delete', { id: l.id })).then(load)}><Trash2 /></IconButton></div>)}
  </Modal>{prompt}</>
}
