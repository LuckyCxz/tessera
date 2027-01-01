import { ArrowDownToLine, ArrowUpToLine, Circle, Copy, Download, Eraser, FlipHorizontal2, Images, LayoutGrid, Minus, MousePointer2, PenLine, Plus, Redo2, Square, Trash2, Type, Undo2, Upload, type LucideIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Button, ColorInput, cx, Empty, IconButton, LazyInput, Modal, Select, Slider, Toggle, useConfirm, useNamePrompt } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { asset, call, errorText } from '@/services/ipc'
import { IMAGES, pickFiles, pickSave, useFileDrop } from '@/services/pick'
import { attempt, toast, useApp } from '@/stores/app'
import { arrange, extract, noFx, pathElement, push, redo, undo, type History } from '@/features/creative/model'
import { Shape } from '@/features/creative/Shape'
import type { Asset, Collection, Project } from '@/types'
import type { Element } from '@/types/creative'

type Tool = 'select' | 'pen' | 'line' | 'rect' | 'ellipse' | 'text' | 'erase'
const tools: [Tool, string, LucideIcon, string][] = [['select', 'Select', MousePointer2, 'v'], ['pen', 'Pen', PenLine, 'p'], ['line', 'Line', Minus, 'l'], ['rect', 'Rectangle', Square, 'r'], ['ellipse', 'Ellipse', Circle, 'o'], ['text', 'Text', Type, 't'], ['erase', 'Eraser', Eraser, 'e']]
const sizes = { desktop: [1920, 1080], square: [1400, 1400], portrait: [1080, 1440], board: [2400, 1500] } as const

export default function CanvasPage() {
  const [projects, set] = useState<Project[]>()
  const [open, setOpen] = useState<Project | null>(null)
  const [confirm, sure] = useConfirm()
  const theme = useApp(s => s.theme)
  const load = () => attempt(call('projects_list')).then(p => p && set(p.sort((a, b) => b.updated - a.updated)))
  useEffect(() => { load() }, [])
  const create = async (k: keyof typeof sizes, name: string) => {
    const p: Project = { id: crypto.randomUUID(), name, width: sizes[k][0], height: sizes[k][1], background: k === 'board' ? '#f3f3f1' : '#ffffff', elements: [], palette: Object.values(theme.colors), thumb: null, updated: Date.now() }
    if ((await attempt(call('project_save', { project: p }))) !== undefined) setOpen(p)
  }
  if (open) return <Editor key={open.id} project={open} onBack={() => { setOpen(null); load() }} />
  return (
    <Page title="Canvas" actions={<><Button icon={<LayoutGrid />} onClick={() => create('board', 'Mood board')}>New mood board</Button><Button icon={<Plus />} onClick={() => create('square', 'Square canvas')}>New square</Button><Button icon={<Plus />} onClick={() => create('portrait', 'Portrait canvas')}>New portrait</Button><Button kind="primary" icon={<Plus />} onClick={() => create('desktop', 'Canvas')}>New canvas</Button></>}>
      {projects?.length === 0 && <Empty icon={<PenLine />} title="Draw, collect, arrange">Sketch on a canvas, or drop images onto a mood board. Export to PNG, JPEG or SVG.</Empty>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-6">{projects?.map(p => (
        <div key={p.id} className="group"><button onClick={() => setOpen(p)} className="block aspect-[4/3] w-full overflow-hidden rounded-[10px] bg-fill p-3 hover:bg-fill2"><Board p={p} className="size-full" /></button>
          <div className="mt-1.5 flex items-center justify-between"><span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="text-sm text-muted">{new Date(p.updated).toLocaleDateString()}</span></span><IconButton label={`Delete ${p.name}`} onClick={() => sure('Delete project?', `“${p.name}” will be removed.`, 'Delete project', () => attempt(call('project_delete', { id: p.id })).then(load))}><Trash2 /></IconButton></div></div>))}</div>{confirm}
    </Page>
  )
}
const Board = ({ p, className }: { p: Project; className?: string }) => <svg viewBox={`0 0 ${p.width} ${p.height}`} className={className} aria-hidden><rect width={p.width} height={p.height} fill={p.background} />{p.elements.map(e => <Shape key={e.id} e={e} />)}</svg>

async function toData(file: string) { const b = await (await fetch(asset('creative', file))).blob(); return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b) }) }

/** A standalone SVG with every image embedded. */
async function toSvg(p: Project) {
  const files = [...new Set(p.elements.flatMap(e => (e.type === 'image' ? [e.file] : [])))]
  const embed = Object.fromEntries(await Promise.all(files.map(async f => [f, await toData(f)])))
  const host = document.createElement('div'), root = createRoot(host)
  flushSync(() => root.render(<svg xmlns="http://www.w3.org/2000/svg" width={p.width} height={p.height} viewBox={`0 0 ${p.width} ${p.height}`}><rect width={p.width} height={p.height} fill={p.background} />{p.elements.map(e => <Shape key={e.id} e={e} embed={embed} />)}</svg>))
  const s = new XMLSerializer().serializeToString(host.firstElementChild!)
  root.unmount()
  return s
}
async function toPng(p: Project, type: string) {
  const img = new Image()
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(await toSvg(p))
  await img.decode()
  const c = document.createElement('canvas'); c.width = p.width; c.height = p.height
  c.getContext('2d')!.drawImage(img, 0, 0)
  return c.toDataURL(type, 0.93)
}

function Editor({ project, onBack }: { project: Project; onBack: () => void }) {
  const theme = useApp(s => s.theme)
  const [meta, setMeta] = useState(project)
  const [h, setH] = useState<History<Element[]>>({ past: [], now: project.elements, next: [] })
  const [live, paintLive] = useState<Element[] | null>(null)
  // The ref is what pointer-up reads: a quick release can arrive before React re-renders.
  const draft = useRef<Element[] | null>(null)
  const setLive = (v: Element[] | null) => { draft.current = v; paintLive(v) }
  const [tool, setTool] = useState<Tool>('select')
  const [sel, setSel] = useState('')
  const [stroke, setStroke] = useState(theme.light ? theme.colors.text : theme.colors.base)
  const [fill, setFill] = useState(theme.colors.accent)
  const [width, setWidth] = useState(6)
  const [shelf, setShelf] = useState(false)
  const host = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null)
  const [room, setRoom] = useState({ w: 600, h: 400 })
  const act = useRef<{ kind: 'draw' | 'shape' | 'move' | 'size' | 'erase'; x: number; y: number; pts: [number, number][]; el?: Element; gone?: Set<string> } | null>(null)
  const els = live ?? h.now
  const e = els.find(x => x.id === sel)
  const p: Project = { ...meta, elements: h.now }
  useLayoutEffect(() => { const ro = new ResizeObserver(([x]) => setRoom({ w: x.contentRect.width, h: x.contentRect.height })); ro.observe(host.current!); return () => ro.disconnect() }, [])
  const k = Math.min((room.w - 48) / p.width, (room.h - 48) / p.height)

  // Saves shortly after the last change, and always when leaving.
  const latest = useRef(p), dirty = useRef(false)
  latest.current = p
  const flush = () => { if (dirty.current) { dirty.current = false; attempt(call('project_save', { project: { ...latest.current, updated: Date.now() } })) } }
  useEffect(() => { if (h.now === project.elements && meta === project) return; dirty.current = true; const t = setTimeout(flush, 800); return () => clearTimeout(t) }, [h.now, meta])
  useEffect(() => flush, [])

  const commit = (next: Element[]) => { setH(x => push(x, next)); setLive(null) }
  const change = (id: string, patch: Partial<Element>) => commit(h.now.map(x => (x.id === id ? ({ ...x, ...patch } as Element) : x)))
  const at = (ev: { clientX: number; clientY: number }): [number, number] => { const r = svg.current!.getBoundingClientRect(); return [(ev.clientX - r.left) / k, (ev.clientY - r.top) / k] }
  const base = (x: number, y: number) => ({ id: crypto.randomUUID(), x, y, w: 1, h: 1, rot: 0, opacity: 1 })

  const place = (a: Asset, x?: number, y?: number): Element => { const s = Math.min(1, (p.width * 0.45) / a.width, (p.height * 0.6) / a.height), w = a.width * s, hh = a.height * s; return { ...base((x ?? p.width / 2) - w / 2, (y ?? p.height / 2) - hh / 2), w, h: hh, type: 'image', file: a.file, fx: { ...noFx } } }
  const bring = async (jobs: Promise<Asset>[], pos?: [number, number]) => {
    const got: Element[] = []
    for (const [i, j] of jobs.entries()) { const a = await attempt(j); if (a) got.push(place(a, pos && pos[0] + i * 40, pos && pos[1] + i * 40)) }
    if (got.length) { setH(x => push(x, [...x.now, ...got])); setSel(got.at(-1)!.id); setTool('select') }
  }
  useFileDrop((paths, pt) => bring(paths.map(path => call('asset_import', { path })), at({ clientX: pt.x, clientY: pt.y })))
  useEffect(() => {
    const paste = (ev: ClipboardEvent) => { const f = [...(ev.clipboardData?.files ?? [])].filter(x => x.type.startsWith('image/')); if (f.length) { ev.preventDefault(); bring(f.map(async x => { const b = new Uint8Array(await x.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return call('asset_import_bytes', { data: btoa(s) }) })) } }
    const key = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return
      const c = ev.ctrlKey || ev.metaKey
      if (c && ev.key.toLowerCase() === 'z') { ev.preventDefault(); setH(ev.shiftKey ? redo : undo) } else if (c && ev.key.toLowerCase() === 'y') { ev.preventDefault(); setH(redo) }
      else if (c && ev.key.toLowerCase() === 'd' && e) { ev.preventDefault(); dup(e) } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && e) { commit(h.now.filter(x => x.id !== e.id)); setSel('') }
      else if (!c) { const t = tools.find(x => x[3] === ev.key); if (t) setTool(t[0]) }
    }
    addEventListener('paste', paste); addEventListener('keydown', key)
    return () => { removeEventListener('paste', paste); removeEventListener('keydown', key) }
  })
  const dup = (x: Element) => { const n = { ...x, id: crypto.randomUUID(), x: x.x + 24, y: x.y + 24 }; commit([...h.now, n]); setSel(n.id) }

  const down = (ev: PointerEvent, el?: Element, size?: boolean) => {
    if (ev.button) return
    ev.stopPropagation()
    svg.current!.setPointerCapture(ev.pointerId)
    const [x, y] = at(ev)
    if (tool === 'select') { setSel(el?.id ?? ''); if (el) act.current = { kind: size ? 'size' : 'move', x, y, pts: [], el }; return }
    if (tool === 'erase') { act.current = { kind: 'erase', x, y, pts: [], gone: new Set(el ? [el.id] : []) }; if (el) setLive(h.now.filter(q => q.id !== el.id)); return }
    if (tool === 'text') { const t: Element = { ...base(x, y - 24), type: 'text', text: 'Text', fill: stroke, size: 48, font: 'Onest Variable', bold: false, w: 110, h: 60 }; commit([...h.now, t]); setSel(t.id); setTool('select'); return }
    act.current = { kind: tool === 'pen' ? 'draw' : 'shape', x, y, pts: [[x, y]] }
  }
  const shape = (a: { x: number; y: number }, x: number, y: number, sq: boolean): Element => {
    let w = x - a.x, hh = y - a.y
    if (sq) { const m = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * m; hh = Math.sign(hh || 1) * m }
    const b = { ...base(Math.min(a.x, a.x + w), Math.min(a.y, a.y + hh)), w: Math.abs(w) || 1, h: Math.abs(hh) || 1 }
    return tool === 'line' ? { ...b, type: 'line', stroke, width, up: w * hh < 0 } : { ...b, type: tool as 'rect', fill, stroke, width: 0, radius: 0 }
  }
  const move = (ev: PointerEvent) => {
    const a = act.current
    if (!a) return
    const [x, y] = at(ev)
    if (a.kind === 'draw') { a.pts.push([x, y]); setLive([...h.now, pathElement(a.pts, stroke, width)]) }
    else if (a.kind === 'shape') setLive([...h.now, shape(a, x, y, ev.shiftKey)])
    else if (a.kind === 'erase') { const id = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-id]')?.getAttribute('data-id'); if (id) { a.gone!.add(id); setLive(h.now.filter(q => !a.gone!.has(q.id))) } }
    else if (a.kind === 'move') setLive(h.now.map(q => (q.id === a.el!.id ? { ...q, x: a.el!.x + x - a.x, y: a.el!.y + y - a.y } : q)))
    else {
      const o = a.el!; let w = Math.max(8, o.w + x - a.x), hh = Math.max(8, o.h + y - a.y)
      if (o.type === 'image' !== ev.shiftKey) hh = (w * o.h) / o.w
      setLive(h.now.map(q => (q.id !== o.id ? q : o.type === 'text' ? { ...o, size: Math.max(8, (o.size * w) / o.w), w, h: (o.h * w) / o.w } : { ...q, w, h: hh })))
      if (o.type === 'text') w = o.w
    }
  }
  const up = () => {
    const a = act.current, d = draft.current
    act.current = null
    if (!a || !d) return
    if (a.kind !== 'draw' && a.kind !== 'shape') return commit(d)
    const n = d.at(-1)!
    if (a.kind === 'shape' && n.w + n.h <= 4) return setLive(null)
    commit(d)
    if (a.kind === 'shape') { setSel(n.id); setTool('select') }
  }

  const save = async (ext: 'png' | 'jpg' | 'svg') => { const path = await pickSave(`${p.name}.${ext}`, { name: ext.toUpperCase(), extensions: [ext] }); if (!path) return; try { await call('creative_export', { path, data: ext === 'svg' ? await toSvg(p) : await toPng(p, ext === 'png' ? 'image/png' : 'image/jpeg') }); toast('Exported') } catch (x) { toast(errorText(x), true) } }
  const pickColors = (file: string) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.drawImage(i, 0, 0, 64, 64); setMeta({ ...meta, palette: [...new Set([...extract(x.getImageData(0, 0, 64, 64).data), ...meta.palette])].slice(0, 18) }) }; toData(file).then(d => { i.src = d }) }

  return (
    <Page flush title={meta.name} actions={<>
      <Button onClick={() => { flush(); onBack() }}>Done</Button>
      <IconButton label="Undo" disabled={!h.past.length} onClick={() => setH(undo)}><Undo2 /></IconButton><IconButton label="Redo" disabled={!h.next.length} onClick={() => setH(redo)}><Redo2 /></IconButton>
      <IconButton label="Arrange images" disabled={!els.some(x => x.type === 'image')} onClick={() => { const r = arrange(h.now, p.width); commit(r.els); if (r.height > p.height) setMeta({ ...meta, height: Math.min(10000, Math.ceil(r.height)) }) }}><LayoutGrid /></IconButton>
      <IconButton label="Collections" onClick={() => setShelf(true)}><Images /></IconButton><Button icon={<Upload />} onClick={async () => { const f = await pickFiles(IMAGES); if (f.length) bring(f.map(path => call('asset_import', { path }))) }}>Add images</Button>
      <Button kind="primary" icon={<Download />} onClick={() => save('png')}>Export PNG</Button></>}
      panel={e ? <Props e={e} change={q => change(e.id, q)} palette={meta.palette} onColors={e.type === 'image' ? () => pickColors(e.file) : undefined} onDup={() => dup(e)} onOrder={front => { const r = h.now.filter(x => x.id !== e.id); commit(front ? [...r, e] : [e, ...r]) }} onDelete={() => { commit(h.now.filter(x => x.id !== e.id)); setSel('') }} /> : <div>
        <h2 className="mb-2 text-lg font-semibold">Canvas</h2><LazyInput aria-label="Name" value={meta.name} onCommit={name => name.trim() && setMeta({ ...meta, name: name.trim() })} />
        <div className="mt-2 flex items-center gap-2 text-sm text-muted"><LazyInput aria-label="Width" type="number" value={String(meta.width)} onCommit={v => setMeta({ ...meta, width: Math.max(16, Math.min(10000, +v || meta.width)) })} />by<LazyInput aria-label="Height" type="number" value={String(meta.height)} onCommit={v => setMeta({ ...meta, height: Math.max(16, Math.min(10000, +v || meta.height)) })} /></div>
        <Lbl t="Background"><ColorInput label="Background" value={meta.background} onChange={background => setMeta({ ...meta, background })} /></Lbl><Lbl t="Line colour"><ColorInput label="Line colour" value={stroke} onChange={setStroke} /></Lbl><Lbl t="Fill colour"><ColorInput label="Fill colour" value={fill} onChange={setFill} /></Lbl>
        <p className="mt-2 mb-1 text-sm text-muted">Line width</p><Slider label="Line width" min={1} max={80} value={width} format={v => `${v} px`} onChange={setWidth} />
        <Palette colors={meta.palette} set={palette => setMeta({ ...meta, palette })} pick={c => (tool === 'rect' || tool === 'ellipse' ? setFill(c) : setStroke(c))} />
        <div className="mt-5 flex gap-2 border-t border-line pt-4"><Button onClick={() => save('svg')}>Export SVG</Button><Button onClick={() => save('jpg')}>Export JPEG</Button></div></div>}>
      <div className="flex h-full">
        <div role="toolbar" aria-label="Tools" className="flex flex-col gap-1 pl-5">{tools.map(([id, label, I, key]) => <IconButton key={id} label={`${label} (${key.toUpperCase()})`} active={tool === id} onClick={() => setTool(id)} className="!size-10 [&_svg]:!size-[18px]"><I /></IconButton>)}</div>
        <div ref={host} className="grid min-w-0 flex-1 place-items-center overflow-hidden">
          <svg ref={svg} viewBox={`0 0 ${p.width} ${p.height}`} width={p.width * k} height={p.height * k} className={cx('touch-none shadow-float', tool !== 'select' && 'cursor-crosshair')} onPointerDown={ev => down(ev)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <rect width={p.width} height={p.height} fill={meta.background} />
            {els.map(x => <g key={x.id} data-id={x.id} onPointerDown={ev => down(ev, x)}><Shape e={x} /></g>)}
            {e && tool === 'select' && <g transform={`translate(${e.x} ${e.y}) rotate(${e.rot} ${e.w / 2} ${e.h / 2})`}><rect width={e.w} height={e.h} fill="none" stroke="var(--accent)" strokeWidth={2 / k} pointerEvents="none" /><circle cx={e.w} cy={e.h} r={7 / k} fill="#fff" stroke="var(--accent)" strokeWidth={2 / k} className="cursor-nwse-resize" onPointerDown={ev => down(ev, e, true)} /></g>}
          </svg>
        </div>
      </div>
      <Shelf open={shelf} onClose={() => setShelf(false)} used={els.flatMap(x => (x.type === 'image' ? [x.file] : []))} onUse={file => { const i = new Image(); i.onload = () => { const n = place({ file, width: i.naturalWidth, height: i.naturalHeight }); setH(x => push(x, [...x.now, n])); setSel(n.id); setShelf(false) }; i.src = asset('creative', file) }} />
    </Page>
  )
}
const Lbl = ({ t, children }: { t: string; children: React.ReactNode }) => <div className="flex min-h-10 items-center justify-between gap-3 text-sm">{t}{children}</div>

function Palette({ colors, set, pick }: { colors: string[]; set: (c: string[]) => void; pick: (c: string) => void }) {
  return <div className="mt-3"><p className="mb-1.5 text-sm text-muted">Palette</p><div className="flex flex-wrap gap-1.5">{colors.map(c => <button key={c} aria-label={`Use ${c}`} title={`${c}. Right-click to remove.`} onClick={() => pick(c)} onContextMenu={ev => { ev.preventDefault(); set(colors.filter(x => x !== c)) }} className="size-7 rounded-md ring-1 ring-line ring-inset" style={{ background: c }} />)}<label className="grid size-7 place-items-center rounded-md bg-fill text-muted hover:bg-fill2" title="Add colour"><Plus className="size-4" /><input type="color" aria-label="Add colour" className="sr-only" onBlur={ev => !colors.includes(ev.target.value) && set([...colors, ev.target.value].slice(-24))} /></label></div></div>
}

function Props({ e, change, palette, onColors, onDup, onOrder, onDelete }: { e: Element; change: (p: Partial<Element>) => void; palette: string[]; onColors?: () => void; onDup: () => void; onOrder: (front: boolean) => void; onDelete: () => void }) {
  const S = (t: string, v: number, min: number, max: number, on: (v: number) => void, unit = '') => <div key={t} className="py-1.5"><p className="mb-1 text-sm text-muted">{t}</p><Slider label={t} min={min} max={max} value={Math.round(v)} format={x => `${x}${unit}`} onChange={on} /></div>
  const title = { path: 'Drawing', line: 'Line', rect: 'Rectangle', ellipse: 'Ellipse', text: 'Text', image: 'Image' }[e.type]
  return <div><h2 className="mb-2 text-lg font-semibold">{title}</h2>
    {e.type === 'text' && <><textarea key={e.id} aria-label="Text" rows={3} defaultValue={e.text} autoFocus onFocus={ev => ev.target.select()} onBlur={ev => { const text = ev.target.value; if (text !== e.text) { const lines = text.split('\n'); change({ text, w: Math.max(20, ...lines.map(l => l.length * e.size * 0.55)), h: lines.length * e.size * 1.25 }) } }} className="w-full resize-none rounded-control bg-fill px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent" />
      <Lbl t="Font"><Select label="Font" value={e.font} onChange={font => change({ font })} options={['Onest Variable', 'Bricolage Grotesque Variable', 'Jost Variable', 'Outfit Variable', 'JetBrains Mono Variable', 'Chakra Petch', 'VT323'].map(f => ({ value: f, label: f.replace(' Variable', '') }))} /></Lbl><Lbl t="Bold"><Toggle label="Bold" on={e.bold} onChange={bold => change({ bold })} /></Lbl>{S('Size', e.size, 8, 300, size => change({ size, w: (e.w * size) / e.size, h: (e.h * size) / e.size }), ' px')}</>}
    {'fill' in e && <Lbl t="Fill"><ColorInput label="Fill" value={e.fill} onChange={fill => change({ fill })} /></Lbl>}
    {'stroke' in e && <Lbl t="Line"><ColorInput label="Line" value={e.stroke} onChange={stroke => change({ stroke })} /></Lbl>}
    {'width' in e && S('Line width', e.width, e.type === 'rect' || e.type === 'ellipse' ? 0 : 1, 80, width => change({ width }), ' px')}
    {e.type === 'rect' && S('Corners', e.radius, 0, 200, radius => change({ radius }), ' px')}
    {e.type === 'image' && <>{S('Brightness', e.fx.brightness, 0, 200, v => change({ fx: { ...e.fx, brightness: v } }), '%')}{S('Contrast', e.fx.contrast, 0, 200, v => change({ fx: { ...e.fx, contrast: v } }), '%')}{S('Saturation', e.fx.saturate, 0, 200, v => change({ fx: { ...e.fx, saturate: v } }), '%')}{S('Blur', e.fx.blur, 0, 40, v => change({ fx: { ...e.fx, blur: v } }), ' px')}<div className="flex gap-2 py-2"><Button icon={<FlipHorizontal2 />} onClick={() => change({ fx: { ...e.fx, flip: !e.fx.flip } })}>Flip</Button><Button onClick={() => change({ fx: { ...noFx } })}>Reset</Button></div><Button onClick={onColors}>Add its colours to the palette</Button></>}
    {S('Rotation', e.rot, -180, 180, rot => change({ rot }), '°')}{S('Opacity', e.opacity * 100, 5, 100, v => change({ opacity: v / 100 }), '%')}
    {'fill' in e && <div className="flex flex-wrap gap-1.5 py-2">{palette.map(c => <button key={c} aria-label={`Fill with ${c}`} onClick={() => change({ fill: c })} className="size-6 rounded-md ring-1 ring-line ring-inset" style={{ background: c }} />)}</div>}
    <div className="mt-3 flex items-center border-t border-line pt-3"><IconButton label="Duplicate" onClick={onDup}><Copy /></IconButton><IconButton label="Bring to front" onClick={() => onOrder(true)}><ArrowUpToLine /></IconButton><IconButton label="Send to back" onClick={() => onOrder(false)}><ArrowDownToLine /></IconButton><Button kind="danger" icon={<Trash2 />} className="ml-auto" onClick={onDelete}>Delete</Button></div></div>
}

/** Image collections: reusable sets of references shared by every project. */
function Shelf({ open, onClose, used, onUse }: { open: boolean; onClose: () => void; used: string[]; onUse: (file: string) => void }) {
  const [items, set] = useState<Collection[]>([])
  const [id, setId] = useState('')
  const [prompt, ask] = useNamePrompt()
  const load = () => attempt(call('collections_list')).then(c => c && set(c))
  useEffect(() => { if (open) load() }, [open])
  const c = items.find(x => x.id === id) ?? items[0]
  const save = (x: Collection) => attempt(call('collection_save', { collection: x })).then(load)
  const add = async () => { if (!c) return; const got: string[] = []; for (const path of await pickFiles(IMAGES)) { const a = await attempt(call('asset_import', { path })); if (a) got.push(a.file) } if (got.length) save({ ...c, images: [...c.images, ...got] }) }
  return <><Modal open={open} onClose={onClose} title="Collections" width={640} footer={<>{c && <Button onClick={() => attempt(call('collection_delete', { id: c.id })).then(load)}>Delete collection</Button>}<Button kind="primary" onClick={() => ask('New collection', 'Create collection', name => { const n = { id: crypto.randomUUID(), name, images: [] }; save(n).then(() => setId(n.id)) })}>New collection</Button></>}>
    {!items.length && <Empty icon={<Images />} title="No collections yet">Keep sets of reference images and reuse them in any project.</Empty>}
    {c && <><div className="mb-3 flex items-center gap-2"><Select label="Collection" value={c.id} onChange={setId} options={items.map(x => ({ value: x.id, label: x.name }))} /><Button icon={<Upload />} onClick={add}>Add images</Button>{used.some(u => !c.images.includes(u)) && <Button onClick={() => save({ ...c, images: [...new Set([...c.images, ...used])] })}>Add this project’s images</Button>}</div>
      <div className="grid grid-cols-4 gap-2">{c.images.map(f => <div key={f} className="group relative"><button onClick={() => onUse(f)} title="Place on canvas" className="block aspect-square w-full overflow-hidden rounded-control bg-fill"><img src={asset('creative', f)} alt="" className="size-full object-cover" /></button><IconButton label="Remove from collection" className="absolute top-1 right-1 !size-6 bg-panel opacity-0 group-hover:opacity-100" onClick={() => save({ ...c, images: c.images.filter(x => x !== f) })}><Trash2 /></IconButton></div>)}</div>{!c.images.length && <p className="py-6 text-center text-sm text-muted">This collection is empty.</p>}</>}
  </Modal>{prompt}</>
}
