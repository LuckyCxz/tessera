import { useEffect, useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { call, useEvent } from '@/services/ipc'
import { patch, toast, useApp } from '@/stores/app'
import type { UpdateState } from '@/types'

export function useUpdate() {
  const [u, set] = useState<UpdateState>()
  useEffect(() => { call('update_get').then(set, () => {}) }, [])
  useEvent('update', set)
  return u
}

/** Asks before updating and lists everything that changed since this version. */
export function UpdatePrompt() {
  const u = useUpdate()
  const skipped = useApp(s => s.settings.updates.skipped)
  useEffect(() => { if (u?.just_updated) { toast('Tessera was updated'); call('update_dismiss') } }, [u?.just_updated])
  const busy = u?.progress != null
  const close = () => { if (!busy) call('update_dismiss') }
  return (
    <Modal open={!!u?.ask && !!u.version} onClose={close} title={`Tessera ${u?.version ?? ''} is available`} width={540}
      footer={<>{!busy && skipped !== u?.version && <Button kind="ghost" className="mr-auto" onClick={() => { patch({ updates: { skipped: u!.version! } }); close() }}>Skip this version</Button>}<Button disabled={busy} onClick={close}>Later</Button><Button kind="primary" disabled={busy} onClick={() => call('update_install').catch(() => {})}>{busy ? (u!.progress! < 100 ? `Downloading ${u!.progress}%` : 'Installing') : 'Update and restart'}</Button></>}>
      {u?.changes.length ? u.changes.map(c => (
        <section key={c.version} className="mb-4"><h3 className="font-semibold">{c.version} <span className="text-sm font-normal text-muted">{new Date(c.date + 'T12:00').toLocaleDateString(undefined, { dateStyle: 'medium' })}</span></h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{c.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></section>
      )) : <p className="text-muted">No release notes were included.</p>}
      {u?.error && <p role="alert" className="rounded-control bg-bad/15 px-3 py-2 text-sm text-bad">{u.error}</p>}
      <p className="text-sm text-muted">Tessera closes for a moment and reopens. Your settings and data stay.</p>
    </Modal>
  )
}
