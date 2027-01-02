import { getCurrentWindow } from '@tauri-apps/api/window'
import { ChevronsDownUp, ChevronsUpDown, Music, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { call, errorText } from '@/services/ipc'
import { useNow, usePoll } from '@/hooks/useLive'
import { patch, useApp } from '@/stores/app'
import { alpha } from '@/styles/theme'
import type { LyricLine, MediaInfo } from '@/types'
import { appName, clock, control, positionAt, useMedia, useTint } from './useMedia'

export function Controls({ m, big, onError }: { m: MediaInfo; big?: boolean; onError?: (s: string) => void }) {
  const go = (type: 'toggle' | 'next' | 'previous') => control({ type }).catch(e => onError?.(errorText(e)))
  const b = 'grid place-items-center rounded-full transition disabled:opacity-30 hover:bg-current/15 active:scale-90'
  const s = big ? 'size-10' : 'size-8'
  return (
    <div className="flex items-center justify-center gap-1" data-nodrag>
      <button aria-label="Previous track" disabled={!m.can_previous} className={`${b} ${s}`} onClick={() => go('previous')}><SkipBack size={big ? 20 : 16} fill="currentColor" /></button>
      <button aria-label={m.playing ? 'Pause' : 'Play'} disabled={!m.can_toggle} className={`${b} ${big ? 'size-13 bg-current/15' : s}`} onClick={() => go('toggle')}>{m.playing ? <Pause size={big ? 24 : 18} fill="currentColor" /> : <Play size={big ? 24 : 18} fill="currentColor" />}</button>
      <button aria-label="Next track" disabled={!m.can_next} className={`${b} ${s}`} onClick={() => go('next')}><SkipForward size={big ? 20 : 16} fill="currentColor" /></button>
    </div>
  )
}

export const Art = ({ m, className }: { m: MediaInfo; className: string }) => m.artwork ? <img src={m.artwork} alt="" draggable={false} className={`pointer-events-none object-cover ${className}`} /> : <span className={`pointer-events-none grid place-items-center bg-white/10 ${className}`}><Music /></span>

/** Where the song is. Clicking it jumps there when the player allows it. */
export const Seek = ({ m, pos, onError }: { m: MediaInfo; pos: number; onError: (s: string) => void }) => (
  <div data-nodrag className={`group relative h-3 ${m.can_seek ? 'cursor-pointer' : 'pointer-events-none'}`} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); control({ type: 'seek', ms: Math.round(((e.clientX - r.left) / r.width) * m.duration_ms) }).catch(x => onError(errorText(x))) }}>
    <div className="absolute inset-x-0 top-1 h-1 overflow-hidden rounded bg-current/20"><i className="block h-full bg-current/90" style={{ width: `${(pos / m.duration_ms) * 100}%` }} /></div>
  </div>
)

export function MediaView() {
  const m = useMedia()
  const { settings: s, theme } = useApp()
  const expanded = s.media.mode === 'expanded'
  const now = useNow(1)
  const tint = useTint(s.media.tint_from_artwork ? m.artwork : null)
  const [err, setErr] = useState('')
  const pos = positionAt(m, now.getTime())
  const bg = tint ?? theme.colors.surface

  useEffect(() => {
    let t = 0
    const un = getCurrentWindow().onMoved(() => { clearTimeout(t); t = window.setTimeout(() => call('media_moved').catch(() => {}), 500) })
    return () => { clearTimeout(t); un.then(f => f()) }
  }, [])
  useEffect(() => { if (err) { const t = setTimeout(() => setErr(''), 3000); return () => clearTimeout(t) } }, [err])
  const wheel = async (d: number) => {
    if (!s.audio.scroll_on_media) return
    try { const v = await call('volume_get'); await call('volume_set', { level: v.level + (d < 0 ? 1 : -1) * s.audio.step }) } catch (e) { setErr(errorText(e)) }
  }
  const bar = m.duration_ms > 0 && <Seek m={m} pos={pos} onError={setErr} />
  const shell = { background: `linear-gradient(150deg, ${alpha(bg, s.media.opacity)}, ${alpha('#0c0d14', s.media.opacity)})`, color: '#fff' }
  const size = <button data-nodrag aria-label={expanded ? 'Make compact' : 'Expand'} title={expanded ? 'Make compact' : 'Expand'} className="grid size-7 place-items-center rounded-full opacity-60 hover:bg-white/15 hover:opacity-100" onClick={() => patch({ media: { mode: expanded ? 'compact' : 'expanded' } })}>{expanded ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}</button>

  if (!m.available) return <div data-tauri-drag-region className="flex h-screen items-center justify-center gap-3 rounded-[22px] text-sm" style={shell}><Music size={18} className="opacity-60" />Nothing is playing</div>
  if (!expanded) return (
    <div data-tauri-drag-region onWheel={e => wheel(e.deltaY)} className="flex h-screen items-center gap-3.5 rounded-[22px] p-3.5" style={shell}>
      <Art m={m} className="size-[84px] shrink-0 rounded-[12px]" />
      <div data-tauri-drag-region className="min-w-0 flex-1">
        <div className="flex items-start"><div className="pointer-events-none min-w-0 flex-1"><p className="truncate font-semibold">{m.title}</p><p className="truncate text-sm opacity-70">{err || m.artist || appName(m.app)}</p></div>{size}</div>
        <div className="mt-1 flex items-center gap-2"><div className="-ml-2"><Controls m={m} onError={setErr} /></div><div className="flex-1">{bar}</div></div>
      </div>
    </div>
  )
  return (
    <div data-tauri-drag-region className="flex h-screen flex-col gap-3 rounded-[26px] p-5" style={shell}>
      <div data-tauri-drag-region className="flex items-center justify-between text-sm opacity-90"><span className="pointer-events-none opacity-70">{appName(m.app)}</span>{size}</div>
      <div className="flex items-center gap-4"><Art m={m} className={`shrink-0 rounded-2xl ${s.media.show_lyrics ? 'size-28' : 'size-64 mx-auto'}`} />{s.media.show_lyrics && <Names m={m} />}</div>
      {!s.media.show_lyrics && <Names m={m} center />}
      {s.media.show_lyrics && <Lyrics m={m} pos={pos} on={s.privacy.online_lyrics} />}
      <div>{bar}{m.duration_ms > 0 && <div className="flex justify-between text-xs opacity-65 tnum"><span>{clock(pos)}</span><span>{clock(m.duration_ms)}</span></div>}</div>
      <Controls m={m} big onError={setErr} />
      <VolumeBar onError={setErr} />
      {err && <p className="text-center text-xs opacity-80">{err}</p>}
    </div>
  )
}
const Names = ({ m, center }: { m: MediaInfo; center?: boolean }) => <div className={`pointer-events-none min-w-0 ${center ? 'text-center' : ''}`}><p className="line-clamp-2 text-lg leading-tight font-semibold">{m.title}</p><p className="mt-1 truncate text-sm opacity-70">{m.artist}</p>{m.album && <p className="truncate text-sm opacity-50">{m.album}</p>}</div>

export function VolumeBar({ onError }: { onError: (s: string) => void }) {
  const { data: v, reload } = usePoll(() => call('volume_get'), 5)
  if (!v) return null
  const set = (p: Promise<unknown>) => p.then(reload, e => onError(errorText(e)))
  return (
    <div data-nodrag className="flex items-center gap-2" style={{ ['--accent' as string]: 'currentColor', ['--fill2' as string]: 'color-mix(in srgb, currentColor 20%, transparent)', ['--text' as string]: 'currentColor' }}>
      <button aria-label={v.muted ? 'Unmute' : 'Mute'} className="opacity-70 hover:opacity-100" onClick={() => set(call('mute_set', { muted: !v.muted }))}>{v.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
      <input type="range" aria-label="Volume" min={0} max={100} key={v.level} defaultValue={v.level} style={{ ['--p' as string]: `${v.level}%` }} onPointerUp={e => set(call('volume_set', { level: +e.currentTarget.value }))} onInput={e => e.currentTarget.style.setProperty('--p', `${e.currentTarget.value}%`)} />
    </div>
  )
}

export function activeLine(lines: LyricLine[], ms: number) { let i = -1; for (let k = 0; k < lines.length && lines[k].ms !== null && lines[k].ms! <= ms; k++) i = k; return i }

export function Lyrics({ m, pos, on }: { m: MediaInfo; pos: number; on: boolean }) {
  const [lines, set] = useState<LyricLine[]>([])
  const [msg, setMsg] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    set([]); setMsg(on ? 'Looking for lyrics' : 'Lyrics come from lrclib.net. Turn them on in Settings, Privacy.')
    if (!on) return
    let live = true
    call('media_lyrics').then(l => { if (live) { set(l); setMsg(l.length ? '' : 'No lyrics found') } }, e => live && setMsg(errorText(e)))
    return () => { live = false }
  }, [m.title, m.artist, on])
  const i = activeLine(lines, pos)
  useEffect(() => { const b = box.current, el = b?.children[i] as HTMLElement | undefined; if (b && el) b.scrollTo({ top: el.offsetTop - b.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' }) }, [i])
  return <div ref={box} data-nodrag className="relative min-h-0 flex-1 overflow-y-auto text-[15px] leading-relaxed font-medium">{msg && <p className="m-auto pt-6 text-center text-sm opacity-60">{msg}</p>}{lines.map((l, k) => <p key={k} className="py-0.5 transition-opacity duration-300" style={{ opacity: l.ms === null ? 0.85 : k === i ? 1 : 0.38 }}>{l.text || '…'}</p>)}</div>
}
