import { useEffect, useState } from 'react'
import { call, useEvent } from '@/services/ipc'
import type { MediaAction, MediaInfo } from '@/types'

export const NOTHING: MediaInfo = { available: false, app: '', title: '', artist: '', album: '', artwork: null, playing: false, position_ms: 0, duration_ms: 0, at: 0, can_next: false, can_previous: false, can_seek: false, can_toggle: false }

/** Where playback is right now, worked out from the last position Windows reported. */
export const positionAt = (m: MediaInfo, now: number) => Math.max(0, Math.min(m.duration_ms || Infinity, m.position_ms + (m.playing && m.at > 0 ? now - m.at : 0)))

export function useMedia() {
  const [m, set] = useState<MediaInfo>(NOTHING)
  useEffect(() => { call('media_get').then(set, () => {}) }, [])
  useEvent('media', set)
  return m
}
export const control = (action: MediaAction) => call('media_control', { action })

export const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
/** "Spotify.exe" or "SpotifyAB.SpotifyMusic_zpdn!Spotify" → "Spotify" */
export const appName = (id: string) => { const s = id.split('!').pop()!.replace(/\.exe$/i, '').split(/[\\.]/).pop()!; return s.charAt(0).toUpperCase() + s.slice(1) }

/** Average colour of the artwork, kept dark enough for white text. */
export function useTint(url: string | null) {
  const [c, set] = useState<string | null>(null)
  useEffect(() => {
    if (!url) return set(null)
    const i = new Image()
    i.onload = () => {
      const k = document.createElement('canvas'); k.width = k.height = 12
      const x = k.getContext('2d'); if (!x) return
      x.drawImage(i, 0, 0, 12, 12)
      const d = x.getImageData(0, 0, 12, 12).data
      let r = 0, g = 0, b = 0, t = 0
      for (let j = 0; j < d.length; j += 4) { const w = Math.max(d[j], d[j + 1], d[j + 2]) - Math.min(d[j], d[j + 1], d[j + 2]) + 8; r += d[j] * w; g += d[j + 1] * w; b += d[j + 2] * w; t += w }
      const m = Math.max(r, g, b) / t, f = m > 90 ? 90 / m : 1
      set(`#${[r, g, b].map(v => Math.round((v / t) * f).toString(16).padStart(2, '0')).join('')}`)
    }
    i.src = url
  }, [url])
  return c
}
