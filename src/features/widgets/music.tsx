import { Music, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { call, errorText } from '@/services/ipc'
import { useNow, usePoll } from '@/hooks/useLive'
import { Art, Controls, Lyrics } from '@/features/media/MediaView'
import { appName, clock, control, positionAt, useMedia } from '@/features/media/useMedia'
import { useSettings } from '@/stores/app'
import type { MediaInfo } from '@/types'
import type { WidgetProps } from './registry'

const Quiet = ({ text }: { text: string }) => <div className="w-body items-center justify-center gap-2 text-center text-[13px]"><Music size={22} className="w-muted" /><p className="w-muted max-w-[32ch]">{text}</p></div>
const NOTHING_ON = 'Nothing is playing. Start a song in any player.'

/** Shows an error briefly, then goes back to normal. */
function useBrief() {
  const [text, set] = useState('')
  useEffect(() => { if (text) { const t = setTimeout(() => set(''), 3000); return () => clearTimeout(t) } }, [text])
  return [text, set] as const
}

function Seek({ m, times, onError }: { m: MediaInfo; times: boolean; onError: (s: string) => void }) {
  useNow(m.playing ? 1 : 60)
  if (m.duration_ms <= 0) return null
  const pos = positionAt(m, Date.now())
  return (
    <div className="w-full">
      <div data-nodrag className={`relative h-3 ${m.can_seek ? 'cursor-pointer' : 'pointer-events-none'}`} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); control({ type: 'seek', ms: Math.round(((e.clientX - r.left) / r.width) * m.duration_ms) }).catch(x => onError(errorText(x))) }}>
        <div className="absolute inset-x-0 top-1 h-1 overflow-hidden rounded" style={{ background: 'color-mix(in srgb, currentColor 22%, transparent)' }}><i className="block h-full" style={{ width: `${(pos / m.duration_ms) * 100}%`, background: 'currentColor' }} /></div>
      </div>
      {times && <div className="flex justify-between text-[11px] opacity-70 tnum"><span>{clock(pos)}</span><span>{clock(m.duration_ms)}</span></div>}
    </div>
  )
}

export function MusicW({ widget, opt }: WidgetProps) {
  const m = useMedia()
  const still = useSettings().appearance.reduce_motion
  const [err, setErr] = useBrief()
  if (!m.available) return <Quiet text={NOTHING_ON} />
  const names = <div className="min-w-0"><p className="truncate text-[15px] leading-tight font-semibold">{m.title}</p><p className="mt-0.5 truncate text-[13px] opacity-75">{err || m.artist || appName(m.app)}</p></div>
  const controls = <div className="-ml-2 flex"><Controls m={m} onError={setErr} /></div>
  const seek = <Seek m={m} times={widget.h >= 150} onError={setErr} />
  if (opt.variant === 'cover') return (
    <div className="absolute inset-0 overflow-hidden text-white" style={{ borderRadius: 'var(--w-radius)' }}>
      <Art m={m} className="absolute inset-0 size-full" />
      <div className="absolute inset-0" style={{ background: 'linear-gradient(transparent 20%, rgb(8 9 14 / .88))' }} />
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4">{names}{controls}{seek}</div>
    </div>
  )
  const size = 'min(calc(100cqh - 32px), 40cqw)'
  return (
    <div className="w-body !flex-row items-center gap-4">
      {opt.variant === 'record'
        ? <div aria-hidden className="relative shrink-0 animate-spin rounded-full" style={{ width: size, height: size, animationDuration: '6s', animationPlayState: m.playing && !still ? 'running' : 'paused', background: 'repeating-radial-gradient(circle, #15161c 0 2px, #24262f 3px 4px)' }}>
            <Art m={m} className="absolute top-[26%] left-[26%] size-[48%] rounded-full" />
            <i className="absolute top-[47%] left-[47%] size-[6%] rounded-full bg-[#15161c]" />
          </div>
        : <div className="shrink-0 overflow-hidden" style={{ width: size, height: size, borderRadius: 'min(12px, var(--w-radius))' }}><Art m={m} className="size-full" /></div>}
      <div className="flex min-w-0 flex-1 flex-col gap-1">{names}{controls}{seek}</div>
    </div>
  )
}

export function LyricsW({ opt }: WidgetProps) {
  const m = useMedia()
  const on = useSettings().privacy.online_lyrics
  useNow(m.playing ? 1 : 60)
  if (!on) return (
    <div className="w-body items-center justify-center gap-3 text-center text-[13px]">
      <p className="w-muted max-w-[34ch]">Lyrics are off. They come from lrclib.net, which is sent the song’s title, artist, album and length.</p>
      <button className="rounded-md px-3 py-1" style={{ background: 'var(--w-fill)' }} onClick={() => call('open_main', { page: 'settings:privacy' })}>Open privacy settings</button>
    </div>
  )
  if (!m.available) return <Quiet text={NOTHING_ON} />
  return (
    <div className="w-body gap-2">
      {opt.song && <div className="w-title truncate">{m.title} <span className="w-muted font-normal">{m.artist}</span></div>}
      <Lyrics m={m} pos={positionAt(m, Date.now())} on={on} />
    </div>
  )
}

export function VolumeW(_: WidgetProps) {
  const { data: v, error, reload } = usePoll(() => call('volume_get'), 5)
  const [err, setErr] = useBrief()
  if (!v) return <Quiet text={error ?? 'Reading volume'} />
  const set = (p: Promise<unknown>) => p.then(reload, e => setErr(errorText(e)))
  const level = Math.round(v.level)
  return (
    <div className="w-body justify-center gap-2" style={{ ['--accent' as string]: 'var(--w-accent)', ['--fill2' as string]: 'var(--w-fill)', ['--text' as string]: 'var(--w-text)' }}>
      <div className="flex justify-between gap-3 text-[13px]"><span className="truncate font-medium">{err || v.device || 'Volume'}</span><span className="w-muted tnum">{v.muted ? 'Muted' : `${level}%`}</span></div>
      <div data-nodrag className="flex items-center gap-3">
        <button aria-label={v.muted ? 'Unmute' : 'Mute'} onClick={() => set(call('mute_set', { muted: !v.muted }))}>{v.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
        <input type="range" aria-label="Volume" min={0} max={100} key={level} defaultValue={level} style={{ ['--p' as string]: `${level}%` }} onInput={e => e.currentTarget.style.setProperty('--p', `${e.currentTarget.value}%`)} onPointerUp={e => set(call('volume_set', { level: +e.currentTarget.value }))} onKeyUp={e => set(call('volume_set', { level: +e.currentTarget.value }))} />
      </div>
    </div>
  )
}
