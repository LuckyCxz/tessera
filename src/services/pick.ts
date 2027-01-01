import { open, save } from '@tauri-apps/plugin-dialog'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { useEffect, useRef, useState } from 'react'

export const MEDIA = { name: 'Images and video', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'mp4', 'm4v', 'webm'] }
export const IMAGES = { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }
type Filter = { name: string; extensions: string[] }

export const pickFiles = async (filter?: Filter): Promise<string[]> => (await open({ multiple: true, filters: filter && [filter] })) ?? []
export const pickFile = (filter?: Filter): Promise<string | null> => open({ multiple: false, filters: filter && [filter] })
export const pickFolder = (): Promise<string | null> => open({ directory: true })
export const pickSave = (defaultPath: string, filter: Filter): Promise<string | null> => save({ defaultPath, filters: [filter] })

/** Files dragged from Explorer onto this window. */
export function useFileDrop(fn: (paths: string[], at: { x: number; y: number }) => void) {
  const [over, set] = useState(false)
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent(({ payload: p }) => {
      set(p.type === 'enter' || p.type === 'over')
      if (p.type === 'drop' && p.paths.length) ref.current(p.paths, { x: p.position.x / devicePixelRatio, y: p.position.y / devicePixelRatio })
    })
    return () => { un.then(f => f(), () => {}) }
  }, [])
  return over
}
