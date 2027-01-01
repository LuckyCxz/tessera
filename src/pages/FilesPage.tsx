import { AppWindow, ClipboardList, Copy, File, Folder, FolderOpen, FolderPlus, Pin, RefreshCw, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, Empty, IconButton, Input, Segmented, useConfirm } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { call, errorText, useEvent } from '@/services/ipc'
import { pickFolder } from '@/services/pick'
import { attempt, patch, useApp } from '@/stores/app'
import { bytes } from '@/features/widgets/live'
import { rank } from '@/features/palette/PaletteView'
import type { AppEntry, Clip, FileHit, IndexStatus } from '@/types'

type Tab = 'files' | 'recent' | 'clipboard' | 'apps'
export default function FilesPage() {
  const [tab, set] = useState<Tab>('files')
  const V = { files: Files, recent: Recent, clipboard: Clipboard, apps: Apps }[tab]
  return <Page title="Files and clipboard" actions={<Segmented label="Section" value={tab} onChange={set} options={[{ value: 'files', label: 'Files' }, { value: 'recent', label: 'Recent' }, { value: 'clipboard', label: 'Clipboard' }, { value: 'apps', label: 'Apps' }]} />}><V /></Page>
}

/** Shown in place of a private feature until the user turns it on. */
const OptIn = ({ icon, title, children, yes, go }: { icon: ReactNode; title: string; children: ReactNode; yes: string; go: () => void }) => <Empty icon={icon} title={title}>{children}<div className="mt-4"><Button kind="primary" onClick={go}>{yes}</Button></div></Empty>

const Hit = ({ f }: { f: FileHit }) => (
  <li className="group flex h-12 items-center gap-3 border-b border-line" onDoubleClick={() => attempt(call('file_open', { path: f.path }))}>{f.dir ? <Folder className="size-5 text-accent" strokeWidth={1.6} /> : <File className="size-5 text-muted" strokeWidth={1.6} />}
    <span className="min-w-0 flex-1"><span className="block truncate">{f.name}</span><span className="block truncate text-sm text-muted">{f.path}</span></span><span className="text-sm text-muted tnum">{!f.dir && bytes(f.size)}</span>
    <Button onClick={() => attempt(call('file_open', { path: f.path }))}>Open</Button><IconButton label="Show in folder" onClick={() => attempt(call('file_reveal', { path: f.path }))}><FolderOpen /></IconButton></li>
)

function Files() {
  const { files, modules } = useApp(s => s.settings)
  const [q, setQ] = useState(''), [hits, setHits] = useState<FileHit[]>([]), [st, setSt] = useState<IndexStatus>()
  useEffect(() => { call('index_status').then(setSt) }, [])
  useEvent('index', setSt)
  useEffect(() => { let live = true; const t = setTimeout(() => call('files_search', { query: q }).then(h => live && setHits(h), () => {}), 80); return () => { live = false; clearTimeout(t) } }, [q, st?.finished])
  const add = async () => { const p = await pickFolder(); if (p && !files.locations.includes(p)) patch({ modules: { files: true }, files: { locations: [...files.locations, p] } }) }
  if (!modules.files || !files.locations.length) return <OptIn icon={<FolderPlus />} title="Choose folders to search" yes="Add folder" go={add}>Tessera lists the names, sizes and dates of files in folders you pick. It never reads what is inside them, and the list stays on this PC.</OptIn>
  return <>
    <Input autoFocus aria-label="Search files" placeholder="Search by name" value={q} onChange={e => setQ(e.target.value)} className="!h-10" />
    <div className="my-3 flex flex-wrap items-center gap-2 text-sm text-muted">{files.locations.map(l => <span key={l} className="flex items-center gap-1 rounded-control bg-fill py-1 pr-1 pl-3">{l}<button aria-label={`Stop searching ${l}`} className="rounded p-0.5 hover:bg-fill2 hover:text-ink" onClick={() => patch({ files: { locations: files.locations.filter(x => x !== l) } })}><X className="size-3.5" /></button></span>)}<Button kind="ghost" icon={<FolderPlus />} onClick={add}>Add folder</Button>
      <span className="ml-auto flex items-center gap-1 tnum">{st?.running ? `Indexing, ${st.files.toLocaleString()} so far` : st?.finished ? `${st.files.toLocaleString()} items${st.skipped ? `, ${st.skipped} unreadable` : ''}, updated ${new Date(st.finished).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}<IconButton label="Update now" disabled={st?.running} onClick={() => call('index_rebuild')}><RefreshCw className={st?.running ? 'animate-spin' : ''} /></IconButton></span></div>
    {q.trim() && !hits.length && <Empty title={`No files named “${q.trim()}”`} />}<ul>{hits.map(f => <Hit key={f.path} f={f} />)}</ul>
  </>
}

function Recent() {
  const on = useApp(s => s.settings.privacy.recent_files)
  const [items, set] = useState<FileHit[]>(), [err, setErr] = useState('')
  useEffect(() => { if (on) call('files_recent').then(set, e => setErr(errorText(e))) }, [on])
  if (!on) return <OptIn icon={<File />} title="Show recent files" yes="Show recent files" go={() => patch({ privacy: { recent_files: true } })}>Reads the list Windows already keeps of files you opened. Nothing new is recorded.</OptIn>
  if (err) return <Empty title="Recent files could not be read">{err}</Empty>
  return items?.length === 0 ? <Empty title="No recent files" /> : <ul>{items?.map(f => <Hit key={f.path} f={f} />)}</ul>
}

function Clipboard() {
  const { modules, privacy } = useApp(s => s.settings)
  const [q, setQ] = useState(''), [items, set] = useState<Clip[]>([])
  const [confirm, sure] = useConfirm()
  const load = () => call('clips_list', { query: q }).then(set, () => {})
  useEffect(() => { load() }, [q])
  useEvent('clipboard', load)
  if (!modules.clipboard) return <OptIn icon={<ClipboardList />} title="Keep a clipboard history" yes="Turn on clipboard history" go={() => patch({ modules: { clipboard: true } })}>Text you copy from now on is saved in Tessera’s database on this PC. It is not encrypted. Items that password managers mark as private are skipped. Images are not saved.</OptIn>
  return <>
    <div className="mb-3 flex gap-2"><Input autoFocus aria-label="Search clipboard" placeholder="Search what you copied" value={q} onChange={e => setQ(e.target.value)} className="!h-10" /><Button className="!h-10" disabled={!items.length} onClick={() => sure('Clear clipboard history?', 'Everything except pinned items will be removed.', 'Clear history', () => attempt(call('clips_clear', { pinnedToo: false })))}>Clear</Button></div>
    {!items.length && <Empty title={q ? 'No matches' : 'Nothing copied yet'}>{!q && `Copy some text and it appears here. The last ${privacy.clipboard_limit} items are kept.`}</Empty>}
    <ul>{items.map(c => <li key={c.id} className="group flex items-center gap-2 border-b border-line py-2.5"><p className="line-clamp-2 min-w-0 flex-1 text-sm break-words whitespace-pre-wrap">{c.text.trim().slice(0, 400)}</p><span className="shrink-0 text-sm text-muted">{new Date(c.at * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
      <IconButton label="Copy" onClick={() => attempt(call('clip_copy', { id: c.id }), 'Copied')}><Copy /></IconButton><IconButton label={c.pinned ? 'Unpin' : 'Pin'} active={c.pinned} onClick={() => attempt(call('clip_pin', { id: c.id, pinned: !c.pinned }))}><Pin /></IconButton><IconButton label="Delete" onClick={() => attempt(call('clip_delete', { id: c.id }))}><Trash2 /></IconButton></li>)}</ul>{confirm}</>
}

function Apps() {
  const [apps, set] = useState<AppEntry[]>(), [q, setQ] = useState(''), [err, setErr] = useState('')
  useEffect(() => { call('apps_list').then(set, e => setErr(errorText(e))) }, [])
  const list = useMemo(() => (apps ?? []).map(a => ({ a, r: rank(a.name, q) })).filter(x => x.r !== undefined).sort((x, y) => x.r! - y.r!), [apps, q])
  if (err) return <Empty icon={<AppWindow />} title="The app list could not be read">{err}</Empty>
  return <><Input autoFocus aria-label="Search apps" placeholder="Search apps" value={q} onChange={e => setQ(e.target.value)} className="mb-3 !h-10" /><div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-1">{list.map(({ a }) => <button key={a.id} onClick={() => attempt(call('app_launch', { id: a.id }))} className="truncate rounded-control px-3 py-2.5 text-left hover:bg-fill2">{a.name}</button>)}</div></>
}
