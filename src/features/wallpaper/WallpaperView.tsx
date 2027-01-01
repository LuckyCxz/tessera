import { useEffect, useRef, useState } from 'react'
import { call, fileUrl, useEvent } from '@/services/ipc'
import { useApp } from '@/stores/app'
import type { Resolved } from '@/types'
import { SceneCanvas } from './SceneCanvas'

export function useResolved(monitor: string) {
  const [r, set] = useState<Resolved>({ type: 'none' })
  const load = () => call('wallpaper_resolve', { monitor }).then(n => set(o => (JSON.stringify(o) === JSON.stringify(n) ? o : n)), () => {})
  useEffect(() => { load() }, [monitor])
  useEvent('wallpaper', load)
  return r
}

/** Full-screen renderer that lives behind the desktop icons. */
export function WallpaperView({ monitor }: { monitor: string }) {
  const r = useResolved(monitor)
  const { settings, playback } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const [hidden, setHidden] = useState(false)
  useEffect(() => { call('wallpaper_hidden').then(h => setHidden(h.includes(monitor)), () => {}) }, [monitor])
  useEvent('wallpaper-hidden', h => setHidden(h.includes(monitor)))
  // A video with its sound on may be wanted even when it is out of sight.
  const heard = r.type === 'media' && r.kind === 'video' && !settings.wallpaper.muted
  const paused = playback.paused || (hidden && !heard)
  useEffect(() => { const v = video.current; if (v) paused ? v.pause() : v.play().catch(() => {}) }, [paused, r])
  if (r.type === 'none') return null
  const fit = { cover: 'cover', contain: 'contain', stretch: 'fill' }[settings.wallpaper.fit] as 'cover'
  return (
    <div className="fixed inset-0 bg-black">
      {r.type === 'scene' && <SceneCanvas {...r} fps={settings.performance.wallpaper_fps} paused={paused} />}
      {r.type === 'media' && r.kind === 'video' && <video ref={video} src={fileUrl(r.path)} loop autoPlay muted={settings.wallpaper.muted} className="size-full" style={{ objectFit: fit }} />}
      {/* Browsers cannot pause a GIF, so a paused one is swapped for its blurred still. */}
      {r.type === 'media' && r.kind !== 'video' && <img src={fileUrl(paused && r.kind === 'animated' && r.blur ? r.blur : r.path)} className="size-full" style={{ objectFit: fit }} />}
    </div>
  )
}
