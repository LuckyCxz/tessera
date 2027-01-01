import { ArrowDownToLine, ArrowUpToLine, Lock, LockOpen, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button, Empty, IconButton, Input, Modal, Segmented, Select, Slider, Toggle, useConfirm, useNamePrompt } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { useFocused } from '@/hooks/useLive'
import { call } from '@/services/ipc'
import { attempt, patch, toast, useApp } from '@/stores/app'
import { useNav } from '@/stores/nav'
import { Guides, ResizeHandle } from '@/features/widgets/handles'
import { kinds, options, registry, styleOptions, type Option } from '@/features/widgets/registry'
import { widgetsOn } from '@/features/widgets/SurfaceView'
import { useGlass } from '@/features/widgets/useGlass'
import { useWidgetDrag } from '@/features/widgets/useDrag'
import { WidgetCard } from '@/features/widgets/WidgetCard'
import { SceneCanvas } from '@/features/wallpaper/SceneCanvas'
import { useResolved } from '@/features/wallpaper/WallpaperView'
import { fileUrl } from '@/services/ipc'
import type { Layout, MonitorInfo, Widget, WidgetKind } from '@/types'

/** The heart of the app: a working miniature of the real desktop. */
export function DesktopPage() {
  const { monitors, widgets, settings } = useApp()
  const sub = useNav(s => s.sub)
  const [monId, setMon] = useState('')
  const mon = monitors.find(m => m.id === monId) ?? monitors.find(m => m.primary) ?? monitors[0]
  const [sel, setSel] = useState('')
  const [adding, setAdding] = useState(false)
  useEffect(() => { if (sub) { setSel(sub); const w = widgets.find(x => x.id === sub); if (w?.monitor) setMon(w.monitor) } }, [sub])
  const selected = widgets.find(w => w.id === sel)
  const locked = settings.widgets.locked

  const add = async (kind: WidgetKind) => {
    if (!mon) return
    const mine = widgetsOn(widgets, mon.id, monitors)
    const w = await attempt(call('widget_add', { kind, monitor: mon.primary ? '' : mon.id, x: 40 + (mine.length % 6) * 32, y: 40 + (mine.length % 6) * 32, config: {} }))
    if (w) { setSel(w.id); setAdding(false); if (!settings.modules.widgets) patch({ modules: { widgets: true } }) }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!selected || (e.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return
      if (e.key === 'Delete') call('widget_remove', { id: selected.id })
      const step = e.shiftKey ? 10 : 1
      const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key]
      if (d && !selected.locked) { e.preventDefault(); call('widget_update', { widget: { ...selected, x: selected.x + d[0], y: selected.y + d[1] } }) }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [selected])

  return (
    <Page title="Desktop" flush
      actions={<>
        {monitors.length > 1 && <Segmented label="Display" value={mon?.id ?? ''} onChange={setMon} options={monitors.map(m => ({ value: m.id, label: `Display ${m.number}` }))} />}
        <Layouts />
        <Button icon={locked ? <Lock /> : <LockOpen />} onClick={() => patch({ widgets: { locked: !locked } })}>{locked ? 'Locked' : 'Unlocked'}</Button>
        <Button kind="primary" icon={<Plus />} onClick={() => setAdding(true)}>Add widget</Button>
      </>}
      panel={selected ? <Inspector key={selected.id} w={selected} monitors={monitors} /> : <Defaults />}>
      {mon ? <Stage mon={mon} sel={sel} onSelect={setSel} onAdd={() => setAdding(true)} /> : <Empty title="No display found">Windows did not report a monitor. Reconnect it, then reopen Tessera.</Empty>}
      <Modal open={adding} onClose={() => setAdding(false)} title="Add a widget" width={640}>
        <div className="grid grid-cols-2 gap-1">
          {kinds.map(k => { const d = registry[k]; return <button key={k} onClick={() => add(k)} className="flex items-center gap-3.5 rounded-control p-3 text-left hover:bg-fill2"><d.icon className="size-6 text-accent" strokeWidth={1.6} /><span><span className="block font-medium">{d.name}</span><span className="block text-sm text-muted">{d.about}</span></span></button> })}
        </div>
      </Modal>
    </Page>
  )
}

function Stage({ mon, sel, onSelect, onAdd }: { mon: MonitorInfo; sel: string; onSelect: (id: string) => void; onAdd: () => void }) {
  const { widgets, monitors, settings, playback } = useApp()
  const focused = useFocused()
  const host = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ w: 700, h: 480 })
  useLayoutEffect(() => { const ro = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height })); ro.observe(host.current!); return () => ro.disconnect() }, [])
  const W = mon.width / mon.scale, H = mon.height / mon.scale
  const scale = Math.max(0.1, Math.min((room.w - 56) / W, (room.h - 48) / H))
  const r = useResolved(mon.id)
  const glass = useGlass(r, W, H)
  const mine = widgetsOn(widgets, mon.id, monitors)
  const drag = useWidgetDrag({ bounds: { w: W, h: H }, scale, peers: mine, onSelect })
  return (
    <div ref={host} className="grid h-full place-items-center" onPointerDown={() => onSelect('')}>
      <div className="relative rounded-[14px] bg-black p-[6px] shadow-float" style={{ width: W * scale + 12, height: H * scale + 12 }}>
        <div className="relative size-full overflow-hidden rounded-[9px] bg-canvas">
          {r.type === 'scene' && <SceneCanvas {...r} fps={20} speed={settings.appearance.reduce_motion ? 0 : r.speed} paused={playback.paused || !focused} />}
          {r.type === 'media' && (r.kind === 'video' ? <video src={fileUrl(r.path)} muted autoPlay loop className="absolute size-full object-cover" /> : <img src={fileUrl(r.path)} alt="" className="absolute size-full object-cover" />)}
          {r.type === 'none' && <p className="absolute inset-x-0 bottom-3 text-center text-xs text-muted">Your own Windows wallpaper shows here</p>}
          <div className="absolute top-0 left-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale})`, opacity: settings.modules.widgets ? 1 : 0.35 }} {...drag.handlers}>
            {mine.map(s => {
              const w = drag.live?.id === s.id ? drag.live : s
              return (
                <div key={w.id} role="button" aria-label={`${registry[w.kind].name} widget`} tabIndex={0} onFocus={() => onSelect(w.id)} className="group absolute outline-none" style={{ left: w.x, top: w.y, width: w.w, height: w.h }} onPointerDown={e => { e.stopPropagation(); drag.start(s, 'move')(e) }}>
                  <div className="pointer-events-none size-full"><WidgetCard widget={w} glass={glass} /></div>
                  {sel === w.id && <><div className="pointer-events-none absolute" style={{ inset: -3 / scale, border: `${2 / scale}px solid var(--accent)`, borderRadius: `calc(var(--w-radius) + ${3 / scale}px)` }} />{!w.locked && !settings.widgets.locked && <div className="absolute right-0 bottom-0 origin-bottom-right" style={{ transform: `scale(${Math.min(2.4, 1 / scale)})` }}><ResizeHandle always onPointerDown={drag.start(s, 'size')} /></div>}</>}
                </div>
              )
            })}
            <Guides guides={drag.guides} />
          </div>
          {!mine.length && <div className="absolute inset-0 grid place-items-center"><Button kind="primary" icon={<Plus />} onPointerDown={e => e.stopPropagation()} onClick={onAdd}>Add your first widget</Button></div>}
        </div>
      </div>
    </div>
  )
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="py-2"><div className="mb-1 text-sm text-muted">{label}</div>{children}</div>
const Line = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex min-h-10 items-center justify-between gap-3 text-sm">{label}{children}</div>

function OptionField({ o, value, set }: { o: Option; value: unknown; set: (v: unknown) => void }) {
  if (o.type === 'toggle') return <Line label={o.label}><Toggle label={o.label} on={!!value} onChange={set} /></Line>
  if (o.type === 'choice') return <Field label={o.label}><Select label={o.label} className="w-full" value={String(value)} onChange={set} options={o.choices.map(([v, l]) => ({ value: v, label: l }))} /></Field>
  if (o.type === 'range') return <Field label={o.label}><Slider label={o.label} value={Number(value)} min={o.min} max={o.max} onChange={set} format={v => `${v} ${o.unit ?? 'px'}`} /></Field>
  return <TextOption label={o.label} value={String(value)} set={set} />
}
function TextOption({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  const [v, setV] = useState(value)
  return <Field label={label}><textarea aria-label={label} rows={3} value={v} onChange={e => setV(e.target.value)} onBlur={() => v !== value && set(v)} className="w-full resize-none rounded-control bg-fill px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent" /></Field>
}

function Inspector({ w, monitors }: { w: Widget; monitors: MonitorInfo[] }) {
  const d = registry[w.kind]
  const save = (p: Partial<Widget>) => attempt(call('widget_update', { widget: { ...w, ...p } }))
  const opt = { ...options(w.kind), ...w.config }
  const num = (k: 'x' | 'y' | 'w' | 'h', label: string) => <label className="flex items-center gap-2 text-sm text-muted">{label}<Input key={w[k]} type="number" defaultValue={Math.round(w[k])} disabled={w.locked} className="tnum" onBlur={e => +e.target.value !== Math.round(w[k]) && save({ [k]: +e.target.value })} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /></label>
  return (
    <div>
      <h2 className="mb-2 flex items-center gap-2.5 text-lg font-semibold"><d.icon className="size-5 text-accent" />{d.name}</h2>
      {[...d.options, ...styleOptions].map(o => <OptionField key={o.key} o={o} value={opt[o.key]} set={v => save({ config: { ...w.config, [o.key]: v } })} />)}
      <Field label="Opacity"><Slider label="Opacity" min={10} max={100} value={Math.round(w.opacity * 100)} format={v => `${v}%`} onChange={v => save({ opacity: v / 100 })} /></Field>
      {d.refresh && <Field label="Refresh every"><Slider label="Refresh every" min={d.refresh[0]} max={d.refresh[1]} step={d.refresh[1] > 600 ? 300 : 1} value={w.refresh} format={v => (v >= 120 ? `${Math.round(v / 60)} min` : `${v} s`)} onChange={v => save({ refresh: v })} /></Field>}
      <div className="my-3 border-t border-line" />
      <div className="grid grid-cols-2 gap-2">{num('x', 'X')}{num('y', 'Y')}{num('w', 'W')}{num('h', 'H')}</div>
      {monitors.length > 1 && <Field label="Display"><Select label="Display" className="w-full" value={w.monitor} onChange={v => save({ monitor: v })} options={[{ value: '', label: 'Main display' }, ...monitors.filter(m => !m.primary).map(m => ({ value: m.id, label: `Display ${m.number}` }))]} /></Field>}
      <div className="mt-2"><Line label="Lock position"><Toggle label="Lock position" on={w.locked} onChange={v => save({ locked: v })} /></Line></div>
      <div className="mt-3 flex items-center gap-1">
        <IconButton label="Bring to front" onClick={() => call('widget_restack', { id: w.id, front: true })}><ArrowUpToLine /></IconButton>
        <IconButton label="Send to back" onClick={() => call('widget_restack', { id: w.id, front: false })}><ArrowDownToLine /></IconButton>
        <Button kind="danger" icon={<Trash2 />} className="ml-auto" onClick={() => call('widget_remove', { id: w.id })}>Remove</Button>
      </div>
    </div>
  )
}

function Defaults() {
  const s = useApp(a => a.settings)
  return (
    <div>
      <h2 className="mb-2 text-lg font-semibold">All widgets</h2>
      <p className="mb-3 text-sm text-muted">Select a widget to edit it. You can also drag widgets on your real desktop.</p>
      <Line label="Show widgets"><Toggle label="Show widgets" on={s.modules.widgets} onChange={v => patch({ modules: { widgets: v } })} /></Line>
      <Line label="Snap to edges and grid"><Toggle label="Snap to edges and grid" on={s.widgets.snap} onChange={v => patch({ widgets: { snap: v } })} /></Line>
      {s.widgets.snap && <><Field label="Grid size"><Slider label="Grid size" min={1} max={64} value={s.widgets.grid} format={v => `${v} px`} onChange={v => patch({ widgets: { grid: v } })} /></Field><p className="text-sm text-muted">Hold Alt while dragging to place freely.</p></>}
    </div>
  )
}

function Layouts() {
  const [open, setOpen] = useState(false)
  const [items, set] = useState<Layout[]>([])
  const [prompt, ask] = useNamePrompt()
  const [confirm, sure] = useConfirm()
  const load = () => attempt(call('layouts_list')).then(l => l && set(l))
  useEffect(() => { if (open) load() }, [open])
  return (
    <>
      <Button icon={<Save />} onClick={() => setOpen(true)}>Layouts</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Saved layouts" footer={<Button kind="primary" onClick={() => ask('Save this layout', 'Save layout', async name => { if (await attempt(call('layout_save', { name, id: null }), 'Layout saved')) load() })}>Save current layout</Button>}>
        {!items.length && <Empty title="No saved layouts">Save the widgets you have now, then switch between arrangements for work, games or evenings.</Empty>}
        {items.map(l => (
          <div key={l.id} className="flex items-center gap-2 border-b border-line py-2 last:border-0"><div className="min-w-0 flex-1"><p className="truncate">{l.name}</p><p className="text-sm text-muted">{l.widgets.length} {l.widgets.length === 1 ? 'widget' : 'widgets'}, saved {new Date(l.created).toLocaleDateString()}</p></div>
            <Button onClick={async () => { if ((await attempt(call('layout_load', { id: l.id }))) !== undefined) { toast(`Loaded ${l.name}`); setOpen(false) } }}>Load</Button>
            <IconButton label={`Delete ${l.name}`} onClick={() => sure('Delete layout?', `“${l.name}” will be removed. Widgets on your desktop stay.`, 'Delete layout', () => attempt(call('layout_delete', { id: l.id })).then(load))}><Trash2 /></IconButton></div>
        ))}
      </Modal>
      {prompt}{confirm}
    </>
  )
}
