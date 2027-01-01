import { AppWindow, ClipboardList, File, Folder, NotebookPen, Pin, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { asset, call, errorText, useEvent } from '@/services/ipc'
import { useApp } from '@/stores/app'
import { bytes } from '@/features/widgets/live'
import type { AppEntry, Clip, FileHit } from '@/types'

interface Item { key: string; group: string; title: string; detail?: string; icon: ReactNode; run: () => Promise<unknown>; alt?: () => Promise<unknown> }

/** Ranks names: exact start, then word start, then anywhere. Undefined means no match. */
export function rank(name: string, q: string): number | undefined {
  const n = name.toLowerCase(), s = q.toLowerCase().trim()
  if (!s) return 3
  if (n.startsWith(s)) return 0
  if (n.split(/[\s\-_.]+/).some(w => w.startsWith(s))) return 1
  if (n.split(/\s+/).map(w => w[0]).join('').startsWith(s)) return 2
  return n.includes(s) ? 3 : undefined
}

const icons = new Map<string, string | null>()
function AppIcon({ id }: { id: string }) {
  const [f, set] = useState(icons.get(id))
  useEffect(() => { if (!icons.has(id)) call('app_icon', { target: id, isApp: true }).then(n => { icons.set(id, n); set(n) }, () => icons.set(id, null)) }, [id])
  return f ? <img src={asset('icons', f)} alt="" className="size-6 object-contain" /> : <AppWindow />
}

export function PaletteView() {
  const { modules } = useApp(s => s.settings)
  const [q, setQ] = useState('')
  const [apps, setApps] = useState<AppEntry[]>([])
  const [files, setFiles] = useState<FileHit[]>([])
  const [clips, setClips] = useState<Clip[]>([])
  const [at, setAt] = useState(0)
  const [msg, setMsg] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  const fresh = () => { setQ(''); setAt(0); setMsg(''); input.current?.focus(); call('apps_list').then(setApps, e => setMsg(errorText(e))) }
  useEffect(fresh, [])
  useEvent('palette-shown', fresh)
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      if (modules.files && q.trim().length > 1) call('files_search', { query: q }).then(f => live && setFiles(f.slice(0, 12)), () => {}); else setFiles([])
      if (modules.clipboard) call('clips_list', { query: q }).then(c => live && setClips(c.slice(0, q ? 8 : 5)), () => {})
    }, 70)
    return () => { live = false; clearTimeout(t) }
  }, [q, modules.files, modules.clipboard])

  const items = useMemo<Item[]>(() => {
    const a = q.trim() ? apps.map(x => ({ x, r: rank(x.name, q) })).filter(x => x.r !== undefined).sort((p, n) => p.r! - n.r! || p.x.name.length - n.x.name.length).slice(0, 7).map(({ x }) => ({ key: x.id, group: 'Apps', title: x.name, icon: <AppIcon id={x.id} />, run: () => call('app_launch', { id: x.id }) })) : []
    return [
      ...a,
      ...files.map(f => ({ key: f.path, group: 'Files', title: f.name, detail: f.path.slice(0, -f.name.length - 1), icon: f.dir ? <Folder /> : <File />, run: () => call('file_open', { path: f.path }), alt: () => call('file_reveal', { path: f.path }) })),
      ...clips.map(c => ({ key: 'c' + c.id, group: 'Clipboard', title: c.text.trim().slice(0, 160), detail: bytes(c.text.length), icon: c.pinned ? <Pin /> : <ClipboardList />, run: () => call('clip_copy', { id: c.id }) })),
      ...(q.trim() ? [{ key: 'note', group: 'Actions', title: `Save “${q.trim().slice(0, 60)}” as a note`, icon: <NotebookPen />, run: () => call('note_save', { item: { id: '', title: q.trim().slice(0, 60), body: q.trim(), pinned: false, updated: Date.now() } }) }] : []),
    ]
  }, [q, apps, files, clips])
  useEffect(() => setAt(0), [q])
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [at])

  const go = (i?: Item, alt = false) => { if (i) (alt && i.alt ? i.alt() : i.run()).then(() => call('palette_toggle'), e => setMsg(errorText(e))) }
  return (
    <div className="flex h-screen flex-col overflow-hidden rounded-panel bg-panel text-ink ring-1 ring-line ring-inset">
      <label className="flex items-center gap-3 px-5 py-4"><Search className="size-5 text-muted" />
        <input ref={input} autoFocus value={q} aria-label="Search" placeholder={`Search apps${modules.files ? ', files' : ''}${modules.clipboard ? ', clipboard' : ''}`} className="w-full bg-transparent text-lg outline-none placeholder:text-muted" onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt(a => Math.min(items.length - 1, a + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt(a => Math.max(0, a - 1)) }
            if (e.key === 'Enter') go(items[at], e.ctrlKey)
            if (e.key === 'Escape') q ? setQ('') : call('palette_toggle')
          }} />
      </label>
      <div ref={list} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto border-t border-line p-2">
        {!items.length && <p className="px-3 py-8 text-center text-sm text-muted">{q.trim() ? 'Nothing found' : 'Start typing to find an app'}</p>}
        {items.map((i, n) => (
          <div key={i.key}>
            {items[n - 1]?.group !== i.group && <p className="px-3 pt-2 pb-1 text-xs text-muted">{i.group}</p>}
            <div role="option" aria-selected={n === at} onMouseMove={() => at !== n && setAt(n)} onClick={e => go(i, e.ctrlKey)} className="flex h-10 items-center gap-3 rounded-control px-3 aria-selected:bg-fill2 [&_svg]:size-5 [&_svg]:text-muted">
              <span className="grid size-6 shrink-0 place-items-center">{i.icon}</span><span className="max-w-[60%] truncate">{i.title}</span><span className="min-w-0 flex-1 truncate text-right text-xs text-muted">{i.detail}</span>
            </div>
          </div>
        ))}
      </div>
      <p className="border-t border-line px-5 py-2 text-xs text-muted">{msg || 'Enter opens. Ctrl+Enter shows a file in its folder.'}</p>
    </div>
  )
}
