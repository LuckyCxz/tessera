import { Bluetooth, Gamepad2, Lock, LogOut, Moon, Power, RotateCcw, Sun, Volume2, VolumeX, Wifi } from 'lucide-react'
import { useState } from 'react'
import { Empty, Group, IconButton, LazyInput, Row, Slider, Toggle, useConfirm } from '@/components/ui'
import { Page } from '@/layouts/Page'
import { call, useEvent } from '@/services/ipc'
import { usePoll, useStats } from '@/hooks/useLive'
import { attempt, patch, useApp } from '@/stores/app'
import { bytes, Graph, speed } from '@/features/widgets/live'
import type { GamingState, PowerAction } from '@/types'

const span = (s: number) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min` }

export default function SystemPage() {
  const cfg = useApp(s => s.settings)
  const { stats: s, history } = useStats(cfg.performance.sample_seconds)
  const disks = usePoll(() => call('system_disks'), 60)
  const gpus = usePoll(() => call('system_gpus'), 0)
  const vol = usePoll(() => call('volume_get'), 4)
  const bright = usePoll(() => call('brightness_get'), 0)
  const radios = usePoll(() => call('radios_get'), 10)
  const game = usePoll(() => call('gaming_get'), 0)
  useEvent('gaming', () => game.reload())
  const [confirm, sure] = useConfirm()
  const [pending, setPending] = useState('')
  const power = (action: PowerAction) => attempt(call('power_action', { action }))
  const g: GamingState | undefined = game.data
  const peak = Math.max(50_000, ...history.map(h => h.down ?? 0))
  const meter = (title: string, value: string, detail: string, vals: number[], max = 100) => (
    <div className="min-w-0"><p className="text-sm text-muted">{title}</p><p className="display mt-0.5 truncate text-2xl font-semibold tnum">{value}</p><p className="truncate text-sm text-muted" title={detail}>{detail}</p><Graph values={vals} max={max} color="var(--accent)" className="mt-3 h-14 w-full" /></div>
  )
  return (
    <Page title="System" actions={<>
      <IconButton label="Lock" onClick={() => power('lock')}><Lock /></IconButton><IconButton label="Sleep" onClick={() => power('sleep')}><Moon /></IconButton>
      <IconButton label="Sign out" onClick={() => sure('Sign out?', 'Open apps will close. Windows asks you to save unsaved work.', 'Sign out', () => power('sign_out'))}><LogOut /></IconButton>
      <IconButton label="Restart" onClick={() => sure('Restart this PC?', 'Open apps will close. Windows asks you to save unsaved work.', 'Restart', () => power('restart'))}><RotateCcw /></IconButton>
      <IconButton label="Shut down" onClick={() => sure('Shut down this PC?', 'Open apps will close. Windows asks you to save unsaved work.', 'Shut down', () => power('shut_down'))}><Power /></IconButton></>}>
      {s && <div className="mb-9 grid grid-cols-3 gap-10">
        {meter('Processor', `${Math.round(s.cpu)}%`, s.cpu_name || `${s.cores} cores`, history.map(h => h.cpu))}
        {meter('Memory', `${Math.round((s.mem_used / s.mem_total) * 100)}%`, `${bytes(s.mem_used)} of ${bytes(s.mem_total)}`, history.map(h => (h.mem_used / h.mem_total) * 100))}
        {meter('Network', speed(s.down), s.up == null ? 'Measuring' : `Up ${speed(s.up)}`, history.map(h => h.down ?? 0), peak)}
      </div>}
      <div className="grid grid-cols-2 gap-x-12">
        <div>
          <Group title="Controls">
            <Row title="Volume" hint={vol.data?.device ?? vol.error} wide>{vol.data && <><IconButton label={vol.data.muted ? 'Unmute' : 'Mute'} onClick={() => attempt(call('mute_set', { muted: !vol.data!.muted })).then(vol.reload)}>{vol.data.muted ? <VolumeX /> : <Volume2 />}</IconButton><Slider label="Volume" min={0} max={100} value={vol.data.level} format={v => `${v}%`} onChange={level => attempt(call('volume_set', { level })).then(vol.reload)} /></>}</Row>
            {bright.data?.map(b => <Row key={b.kind + b.index} title={bright.data!.length > 1 ? b.name : 'Brightness'} hint={bright.data!.length > 1 ? 'Brightness' : b.name} wide><Sun className="size-4 shrink-0 text-muted" /><Slider label={`Brightness, ${b.name}`} min={0} max={100} value={b.level} format={v => `${v}%`} onChange={level => attempt(call('brightness_set', { kind: b.kind, index: b.index, level })).then(bright.reload)} /></Row>)}
            {bright.data?.length === 0 && <Row title="Brightness" hint="None of your displays let Windows apps change brightness. Use the buttons on the monitor." />}
            {(['wifi', 'bluetooth'] as const).map(k => { const r = radios.data?.find(x => x.kind === k); const I = k === 'wifi' ? Wifi : Bluetooth, name = k === 'wifi' ? 'Wi-Fi' : 'Bluetooth'; return (
              <Row key={k} title={name} hint={!r ? (radios.data ? 'No adapter found' : radios.error) : r.state === 'disabled' ? 'Turned off in hardware or Device Manager' : k === 'wifi' && s?.connection?.kind === 'wifi' ? `Connected to ${s.connection.name}` : r.state === 'on' ? 'On' : 'Off'}><I className="size-4 text-muted" />{r && r.state !== 'disabled' && <Toggle label={name} disabled={pending === k} on={r.state === 'on'} onChange={async on => { setPending(k); await attempt(call('radio_set', { kind: k, on })); await radios.reload(); setPending('') }} />}</Row>) })}
          </Group>
          <Group title="Gaming mode">
            <Row title="Detect fullscreen apps" hint="Hides Tessera’s windows while you play, then puts them back. Your apps and Windows settings are never touched."><Toggle label="Detect fullscreen apps" on={cfg.gaming.enabled} onChange={enabled => patch({ gaming: { enabled } })} /></Row>
            {cfg.gaming.enabled && <>
              <Row title="Turn on now" hint={g?.active ? `Active: ${g.app?.split('\\').pop()}` : undefined}><Gamepad2 className="size-4 text-muted" /><Toggle label="Turn on now" on={!!g?.forced} onChange={on => call('gaming_force', { on }).then(game.reload)} /></Row>
              {([['hide_widgets', 'Hide widgets'], ['hide_dock', 'Hide the dock'], ['hide_overlay', 'Hide the top bar and music'], ['pause_wallpaper', 'Pause live wallpapers']] as const).map(([k, l]) => <Row key={k} title={l}><Toggle label={l} on={cfg.gaming[k]} onChange={v => patch({ gaming: { [k]: v } })} /></Row>)}
              <Row title="Ignore these programs" hint="Separate with commas, for example vlc.exe" wide><LazyInput aria-label="Ignored programs" placeholder="None" value={cfg.gaming.ignore.join(', ')} onCommit={v => patch({ gaming: { ignore: v.split(',').map(x => x.trim()).filter(Boolean) } })} /></Row></>}
          </Group>
        </div>
        <div>
          <Group title="This PC">
            {!s && <Empty title="Reading system information" />}
            {s?.battery && <Row title="Battery" hint={s.battery.charging ? 'Charging' : s.battery.plugged_in ? 'Plugged in' : s.battery.remaining ? `About ${span(s.battery.remaining)} left` : 'On battery'}><span className="tnum">{s.battery.percent}%</span></Row>}
            {s && !s.battery && <Row title="Battery" hint="No battery found" />}
            <Row title="Connection" hint={s?.connection ? (s.connection.online ? { wifi: 'Wi-Fi', ethernet: 'Ethernet', mobile: 'Mobile data' }[s.connection.kind] ?? 'Connected' : 'No internet') : 'Not available'}><span className="truncate">{s?.connection?.online ? s.connection.name : ''}</span></Row>
            {gpus.data?.map(x => <Row key={x.name} title="Graphics" hint={x.name}><span className="text-muted tnum">{x.memory > 0 ? bytes(x.memory) : 'Shared memory'}</span></Row>)}
            {gpus.data?.length === 0 && <Row title="Graphics" hint="Not available" />}
            {s && <Row title="Running for"><span className="tnum">{span(s.uptime)}</span></Row>}
          </Group>
          <Group title="Storage">{disks.data?.map(d => { const u = ((d.total - d.free) / d.total) * 100; return <div key={d.mount} className="py-3"><div className="mb-2 flex justify-between text-sm"><span>{d.mount.replace(/\\$/, '')} <span className="text-muted">{d.name}</span></span><span className="text-muted tnum">{bytes(d.free)} free of {bytes(d.total)}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-fill2"><i className={`block h-full rounded-full ${u > 90 ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${u}%` }} /></div></div> })}{disks.error && <p className="py-3 text-sm text-muted">{disks.error}</p>}</Group>
        </div>
      </div>{confirm}
    </Page>
  )
}
