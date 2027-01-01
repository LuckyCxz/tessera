import { Check, Copy, Download, Pencil, Trash2, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Checkbox, ColorInput, cx, IconButton, Input, Modal, Select, Slider, useConfirm } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { call } from '@/services/ipc'
import { pickFile, pickSave } from '@/services/pick'
import { attempt, patch, useApp } from '@/stores/app'
import { contrast } from '@/styles/theme'
import { ThemeThumb } from '@/features/themes/ThemeThumb'
import type { Colors, LibraryItem, Parts, Theme } from '@/types'

const FONTS = ['Onest', 'Bricolage Grotesque', 'Jost', 'Outfit', 'JetBrains Mono', 'Chakra Petch', 'VT323']
const FILE = { name: 'Tessera theme', extensions: ['tessera'] }

export default function ThemesPage() {
  const { settings, widgets, monitors, wallpapers, dock } = useApp()
  const [themes, set] = useState<Theme[]>([])
  const [lib, setLib] = useState<LibraryItem[]>([])
  const [id, setId] = useState(settings.active_theme)
  const [parts, setParts] = useState<Parts>({ colors: true, wallpaper: true, widgets: true, dock: true })
  const [edit, setEdit] = useState<Theme | null>(null)
  const [confirm, sure] = useConfirm()
  const load = () => attempt(Promise.all([call('themes_list'), call('wallpapers_list')])).then(r => { if (r) { set(r[0]); setLib(r[1]) } })
  useEffect(() => { load() }, [])
  const t = themes.find(x => x.id === id) ?? themes[0]
  const main = monitors.find(m => m.primary)
  const ratio = main ? main.width / main.height : 16 / 9

  const apply = async () => {
    if (parts.wallpaper && !settings.modules.wallpaper && !(await patch({ modules: { wallpaper: true } }))) return
    await attempt(call('theme_apply', { id: t.id, parts }), `${t.name} applied`)
  }
  /** Captures the desktop as it is right now into a copy of the selected theme. */
  const fromDesktop = (): Theme => {
    const W = main ? main.width / main.scale : 1920, H = main ? main.height / main.scale : 1080, d = settings.dock
    const unit = (v: number) => Math.max(0, Math.min(1, v))
    return { ...t, id: '', builtin: false, name: 'My desktop', author: '', description: 'Saved from my desktop.', wallpaper: wallpapers.monitors['']?.source ?? { type: 'none' },
      widgets: widgets.slice(0, 40).map(w => ({ kind: w.kind, x: unit(w.x / W), y: unit(w.y / H), w: w.w, h: w.h, config: w.config })),
      dock: { position: d.position, icon_size: d.icon_size, gap: d.gap, magnification: d.magnification, opacity: d.opacity, radius: d.radius, background: d.background, items: dock } }
  }
  if (!t) return null
  const part = (k: keyof Parts, label: string) => <label className="flex h-8 items-center gap-3 text-sm"><Checkbox label={label} on={parts[k]} onChange={v => setParts({ ...parts, [k]: v })} />{label}</label>
  return (
    <Page title="Themes"
      actions={<><Button icon={<Upload />} onClick={async () => { const path = await pickFile(FILE); if (path) { const n = await attempt(call('theme_import', { path }), 'Theme installed'); if (n) { await load(); setId(n.id) } } }}>Import</Button><Button kind="primary" icon={<Copy />} onClick={() => setEdit(fromDesktop())}>Save my desktop as a theme</Button></>}
      panel={<div>
        <div className="overflow-hidden rounded-[10px]"><ThemeThumb theme={t} ratio={ratio} library={lib} /></div>
        <h2 className="display mt-3 text-xl font-semibold">{t.name}</h2><p className="text-sm text-muted">{t.description}</p>{t.author && <p className="mt-1 text-sm text-muted">By {t.author}</p>}
        <div className="mt-3 flex gap-1.5">{Object.entries(t.colors).map(([k, c]) => <i key={k} title={`${k} ${c}`} className="h-6 flex-1 rounded-md ring-1 ring-line ring-inset" style={{ background: c }} />)}</div>
        <div className="mt-4 border-t border-line pt-3">{part('colors', 'Colours and type')}{part('wallpaper', 'Wallpaper')}{part('widgets', 'Widgets')}{part('dock', 'Dock style')}</div>
        {parts.widgets && widgets.length > 0 && <p className="mt-1 text-sm text-muted">Your current widgets are kept in Layouts as “Before last theme”.</p>}
        <Button kind="primary" className="mt-3 w-full" disabled={!Object.values(parts).some(Boolean)} onClick={apply}>Apply {t.name}</Button>
        <div className="mt-2 flex gap-1">
          <Button kind="ghost" icon={<Pencil />} onClick={() => setEdit(t.builtin ? { ...t, id: '', builtin: false, author: '', name: `${t.name} copy` } : t)}>Customize</Button>
          <IconButton label="Export theme" onClick={async () => { const path = await pickSave(`${t.name}.tessera`, FILE); if (path) attempt(call('theme_export', { id: t.id, path }), 'Theme exported') }}><Download /></IconButton>
          {!t.builtin && <IconButton label="Delete theme" onClick={() => sure('Delete theme?', `“${t.name}” will be removed. Your desktop stays as it is.`, 'Delete theme', () => attempt(call('theme_delete', { id: t.id })).then(load))}><Trash2 /></IconButton>}
        </div>
      </div>}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-6 gap-y-6 pt-1">
        {themes.map(x => (
          <button key={x.id} aria-pressed={x.id === t.id} onClick={() => setId(x.id)} onDoubleClick={apply} className="text-left"><span className={cx('block overflow-hidden rounded-card ring-2 ring-offset-2 ring-offset-panel transition-shadow', x.id === t.id ? 'ring-accent' : 'ring-transparent hover:ring-line')}><ThemeThumb theme={x} ratio={ratio} library={lib} /></span>
            <span className="mt-2.5 flex items-center gap-2 font-medium">{x.name}{settings.active_theme === x.id && <span className="flex items-center gap-1 text-sm font-normal text-accent"><Check className="size-4" />In use</span>}</span></button>
        ))}
      </div>
      {edit && <Editor key={edit.id || 'new'} theme={edit} lib={lib} ratio={ratio} onClose={() => setEdit(null)} onSaved={async n => { setEdit(null); await load(); setId(n.id) }} />}
      {confirm}
    </Page>
  )
}

function Editor({ theme, lib, ratio, onClose, onSaved }: { theme: Theme; lib: LibraryItem[]; ratio: number; onClose: () => void; onSaved: (t: Theme) => void }) {
  const [t, set] = useState(theme)
  const up = <K extends 'typography' | 'surface' | 'motion' | 'dock'>(k: K, p: Partial<Theme[K]>) => set({ ...t, [k]: { ...t[k], ...p } })
  const names: Record<keyof Colors, string> = { base: 'Background', surface: 'Surface', text: 'Text', muted: 'Quiet text', accent: 'Accent', accent2: 'Second accent' }
  const H = ({ children }: { children: string }) => <h3 className="mt-5 mb-1 font-semibold">{children}</h3>
  const R = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex min-h-10 items-center gap-4 text-sm"><span className="w-32 shrink-0 text-muted">{label}</span><span className="flex min-w-0 flex-1 items-center">{children}</span></div>
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const sel = (label: string, value: string, opts: string[], on: (v: string) => void) => <Select label={label} className="w-full" value={value} onChange={on} options={opts.map(o => ({ value: o, label: o[0].toUpperCase() + o.slice(1) }))} />
  return (
    <Modal open onClose={onClose} title="Customize theme" width={860} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!t.name.trim()} onClick={async () => { const n = await attempt(call('theme_save', { theme: t }), 'Theme saved'); if (n) onSaved(n) }}>Save theme</Button></>}>
      <div className="grid grid-cols-[1fr_340px] gap-7">
        <div>
          <Input aria-label="Theme name" placeholder="Theme name" maxLength={80} value={t.name} onChange={e => set({ ...t, name: e.target.value })} /><Input aria-label="Description" placeholder="Description" maxLength={300} className="mt-2" value={t.description} onChange={e => set({ ...t, description: e.target.value })} />
          <H>Colours</H><div className="grid grid-cols-2 gap-x-4">{(Object.keys(names) as (keyof Colors)[]).map(k => <div key={k} className="flex h-10 items-center gap-3 text-sm"><ColorInput label={names[k]} value={t.colors[k]} onChange={c => set({ ...t, colors: { ...t.colors, [k]: c } })} />{names[k]}</div>)}</div>
          {contrast(t.colors.text, t.colors.surface) < 4.5 && <p className="text-sm text-bad">Text is hard to read on this surface colour.</p>}
          <H>Type</H>{R({ label: 'Headings', children: sel('Headings', t.typography.display, FONTS, display => up('typography', { display })) })}{R({ label: 'Text', children: sel('Text', t.typography.body, FONTS, body => up('typography', { body })) })}{R({ label: 'Weight', children: <Slider label="Weight" min={200} max={800} step={100} value={t.typography.weight} format={String} onChange={weight => up('typography', { weight })} /> })}
          <H>Surfaces</H>{R({ label: 'Style', children: sel('Style', t.surface.style, ['glass', 'solid', 'outline', 'bare'], style => up('surface', { style })) })}
          {R({ label: 'Corners', children: <Slider label="Corners" min={0} max={48} value={t.surface.radius} format={v => `${v} px`} onChange={radius => up('surface', { radius })} /> })}{R({ label: 'Opacity', children: <Slider label="Opacity" min={0} max={1} step={0.02} value={t.surface.opacity} format={pct} onChange={opacity => up('surface', { opacity })} /> })}
          {R({ label: 'Blur', children: <Slider label="Blur" min={0} max={60} value={t.surface.blur} format={v => `${v} px`} onChange={blur => up('surface', { blur })} /> })}{R({ label: 'Outline', children: <Slider label="Outline" min={0} max={1} step={0.02} value={t.surface.border} format={pct} onChange={border => up('surface', { border })} /> })}{R({ label: 'Shadow', children: <Slider label="Shadow" min={0} max={1} step={0.05} value={t.surface.shadow} format={pct} onChange={shadow => up('surface', { shadow })} /> })}
          <H>Motion</H>{R({ label: 'Feel', children: sel('Feel', t.motion.feel, ['soft', 'spring', 'snap'], feel => up('motion', { feel })) })}{R({ label: 'Speed', children: <Slider label="Motion speed" min={0} max={2} step={0.1} value={t.motion.speed} format={v => (v ? `${v.toFixed(1)}×` : 'Off')} onChange={speed => up('motion', { speed })} /> })}
        </div>
        <div><div className="sticky top-0"><div className="overflow-hidden rounded-card"><ThemeThumb theme={t} ratio={ratio} library={lib} /></div><p className="mt-3 text-sm text-muted">Wallpaper, widget positions and dock come from the desktop or theme you started with. To change them, arrange your desktop, then choose “Save my desktop as a theme”.</p></div></div>
      </div>
    </Modal>
  )
}
