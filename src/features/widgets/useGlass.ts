import { useMemo } from 'react'
import { fileUrl } from '@/services/ipc'
import { useApp } from '@/stores/app'
import { still } from '@/features/wallpaper/scenes'
import type { Resolved } from '@/types'
import type { Glass } from './WidgetCard'

/** The blurred backdrop for glass widgets, or null when there is nothing to sample. */
export function useGlass(r: Resolved, w: number, h: number): Glass | null {
  const surface = useApp(s => s.theme.surface)
  return useMemo(() => {
    if (surface.style !== 'glass' || surface.blur < 1) return null
    if (r.type === 'scene') { const image = still(r.scene, r.colors, 320, Math.round((320 * h) / w), Math.max(2, surface.blur / 5)); return image ? { image, w, h, blur: surface.blur } : null }
    if (r.type === 'media' && r.blur) return { image: fileUrl(r.blur), w, h, blur: surface.blur }
    return null
  }, [r, w, h, surface.style, surface.blur])
}
