import { useEffect, useState } from 'react'
import { Button, cx, Modal, Row, Toggle } from '@/components/ui'
import { call } from '@/services/ipc'
import { attempt, patch, useApp } from '@/stores/app'
import { ThemeThumb } from '@/features/themes/ThemeThumb'
import type { Theme } from '@/types'

/** First run: pick a look, choose what runs. Nothing changes until "Set up my desktop". */
export function Welcome() {
  const mons = useApp(s => s.monitors)
  const [themes, setThemes] = useState<Theme[]>([])
  const [pick, setPick] = useState('midnight')
  const [m, setM] = useState({ wallpaper: true, dock: false, overlay: false })
  const [busy, setBusy] = useState(false)
  useEffect(() => { call('themes_list').then(setThemes, () => {}) }, [])
  const main = mons.find(x => x.primary)
  const finish = async () => {
    setBusy(true)
    if (await patch({ modules: { ...m, widgets: true } })) {
      await attempt(call('theme_apply', { id: pick, parts: { colors: true, wallpaper: m.wallpaper, widgets: true, dock: true } }))
      await patch({ onboarded: true })
    }
    setBusy(false)
  }
  return (
    <Modal open onClose={() => patch({ onboarded: true })} title="Choose a starting look" width={760} footer={<><Button onClick={() => patch({ onboarded: true })}>Start empty</Button><Button kind="primary" disabled={busy || !themes.length} onClick={finish}>Set up my desktop</Button></>}>
      <div className="grid grid-cols-4 gap-3">
        {themes.slice(0, 8).map(t => (
          <button key={t.id} aria-pressed={pick === t.id} onClick={() => setPick(t.id)} className="text-left"><span className={cx('block overflow-hidden rounded-[10px] ring-2 transition-shadow', pick === t.id ? 'ring-accent' : 'ring-transparent hover:ring-line')}><ThemeThumb theme={t} ratio={main ? main.width / main.height : 16 / 9} /></span><span className="mt-1.5 block text-sm">{t.name}</span></button>
        ))}
      </div>
      <div className="mt-5 divide-y divide-line">
        <Row title="Replace my wallpaper" hint="Your current wallpaper is remembered, so you can put it back from Settings."><Toggle label="Replace my wallpaper" on={m.wallpaper} onChange={v => setM({ ...m, wallpaper: v })} /></Row>
        <Row title="Show a dock" hint="Sits beside the Windows taskbar. Nothing is removed."><Toggle label="Show a dock" on={m.dock} onChange={v => setM({ ...m, dock: v })} /></Row>
        <Row title="Show the top bar" hint="Clock, music and reminders at the top of the screen."><Toggle label="Show the top bar" on={m.overlay} onChange={v => setM({ ...m, overlay: v })} /></Row>
      </div>
    </Modal>
  )
}
