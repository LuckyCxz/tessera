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
  useEffect(() => { const v = video.current; if (v) playback.paused ? v.pause() : v.play().catch(() => {}) }, [playback.paused, r])
  if (r.type === 'none') return null
  const fit = { cover: 'cover', contain: 'contain', stretch: 'fill' }[settings.wallpaper.fit] as 'cover'
  return (
    <div className="fixed inset-0 bg-black">
      {r.type === 'scene' && <SceneCanvas {...r} fps={settings.performance.wallpaper_fps} paused={playback.paused} />}
      {r.type === 'media' && r.kind === 'video' && <video ref={video} src={fileUrl(r.path)} loop autoPlay muted={settings.wallpaper.muted} className="size-full" style={{ objectFit: fit }} />}
      {/* Browsers cannot pause a GIF, so a paused one is swapped for its blurred still. */}
      {r.type === 'media' && r.kind !== 'video' && <img src={fileUrl(playback.paused && r.kind === 'animated' && r.blur ? r.blur : r.path)} className="size-full" style={{ objectFit: fit }} />}
    </div>
  )
}
