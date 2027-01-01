import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { useEffect, useRef } from 'react'
import type { Commands } from '@/types/commands'
import type { Events } from '@/types/events'

type Args<K extends keyof Commands> = Commands[K]['args'] extends void ? [] : [Commands[K]['args']]

/** Typed command call. Rejects with the backend's readable message. */
export function call<K extends keyof Commands>(cmd: K, ...args: Args<K>): Promise<Commands[K]['result']> {
  return invoke<Commands[K]['result']>(cmd, args[0] as Record<string, unknown> | undefined)
}

/** Subscribes until the returned function is called, even if that happens before `listen` resolves. */
export function on<K extends keyof Events>(event: K, fn: (payload: Events[K]) => void): () => void {
  let off: (() => void) | undefined
  let gone = false
  listen<Events[K]>(event, e => fn(e.payload)).then(u => (gone ? u() : (off = u)), () => {})
  return () => { gone = true; off?.() }
}

export function useEvent<K extends keyof Events>(event: K, fn: (payload: Events[K]) => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => on(event, p => ref.current(p)), [event])
}

const dirs: Partial<Record<'library' | 'creative' | 'icons', string>> = {}
export async function loadDirs() {
  await Promise.all((['library', 'creative', 'icons'] as const).map(async k => { dirs[k] = await call('asset_dir', { kind: k }) }))
}
/** URL for a file in one of the app's own folders. */
export function asset(kind: 'library' | 'creative' | 'icons', file: string) {
  const d = dirs[kind] ?? ''
  return fileUrl(d + (d.includes('\\') ? '\\' : '/') + file)
}
export const fileUrl = (path: string) => convertFileSrc(path)
export const errorText = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : 'Something went wrong')
