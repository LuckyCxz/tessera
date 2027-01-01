import { Battery, BatteryCharging, ChevronUp, LayoutGrid, Plug, Wifi, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { call } from '@/services/ipc'
import { useNow, usePoll } from '@/hooks/useLive'
import { useApp } from '@/stores/app'
import type { ShellKey } from '@/types'

/** What the dock needs to stand in for the taskbar: Start on one end, status and clock on the other. */
export function useShell(onError: (e: unknown) => void) { return (what: ShellKey) => { call('shell_open', { what }).catch(onError) } }

const Btn = ({ label, onClick, children, side }: { label: string; onClick: () => void; children: ReactNode; side: boolean }) => <button type="button" aria-label={label} title={label} onClick={onClick} className={`relative flex shrink-0 items-center justify-center gap-1.5 self-center rounded-lg text-[12.5px] leading-tight hover:bg-white/10 ${side ? 'min-h-9 w-full flex-col py-1' : 'h-10 min-w-9 px-2'}`} style={{ color: 'var(--w-text)' }}>{children}</button>

export function StartButton({ side, go }: { side: boolean; go: (k: ShellKey) => void }) {
  return <Btn side={side} label="Start" onClick={() => go('start')}><LayoutGrid size={22} /></Btn>
}

export function Status({ side, go }: { side: boolean; go: (k: ShellKey) => void }) {
  const { taskbar: t, general } = useApp(s => s.settings)
  const now = useNow(10)
  const { data: s } = usePoll(() => (t.status ? call('system_stats') : Promise.resolve(undefined)), t.status ? 15 : 0, [t.status])
  const b = s?.battery
  return <>
    <Btn side={side} label="Show tray icons" onClick={() => go('tray')}><ChevronUp size={17} /></Btn>
    {t.status && <Btn side={side} label="Quick settings" onClick={() => go('quick_settings')}>
      {s?.connection?.online === false ? <WifiOff size={17} /> : <Wifi size={17} />}
      {b ? <span className="flex items-center gap-1 tnum">{b.charging ? <BatteryCharging size={18} /> : <Battery size={18} />}{b.percent}%</span> : <Plug size={15} className="opacity-60" />}
    </Btn>}
    {t.clock && <Btn side={side} label="Notifications and calendar" onClick={() => go('notifications')}><span className={`tnum ${side ? 'text-center' : 'text-right'}`}><span className="block font-semibold">{now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !general.clock_24h })}</span><span className="block text-[11px] opacity-70">{now.toLocaleDateString(undefined, side ? { day: 'numeric', month: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' })}</span></span></Btn>}
  </>
}
