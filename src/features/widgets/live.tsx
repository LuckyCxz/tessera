import { Cloud, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from 'lucide-react'
import { call, useEvent } from '@/services/ipc'
import { usePoll, useStats } from '@/hooks/useLive'
import type { WidgetProps } from './registry'

export const bytes = (n: number, digits = 1) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1000 && i < 4) { n /= 1024; i++ } return `${n.toFixed(i < 2 || n >= 100 ? 0 : digits)} ${u[i]}` }
export const speed = (n: number | null | undefined) => (n == null ? 'Measuring' : `${bytes(n)}/s`)

const Note = ({ text }: { text: string }) => <div className="w-body"><p className="w-muted m-auto max-w-[32ch] text-center text-[13px]">{text}</p></div>

function sky(s: string, day: boolean): LucideIcon {
  return ({ clear: day ? Sun : Moon, partly: day ? CloudSun : CloudMoon, cloudy: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning } as Record<string, LucideIcon>)[s] ?? Cloud
}
const words: Record<string, string> = { clear: 'Clear', partly: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog', rain: 'Rain', snow: 'Snow', storm: 'Thunderstorm' }

export function WeatherW({ widget, opt }: WidgetProps) {
  const { data: w, error, reload } = usePoll(() => call('weather_get'), widget.refresh || 1800)
  useEvent('settings', reload)
  if (!w) return <Note text={error ?? 'Loading weather'} />
  const Icon = sky(w.sky, w.day)
  const old = Date.now() - w.at > 2 * 3600e3
  return (
    <div className="w-body justify-between gap-2">
      <div className="flex items-start gap-3">
        <span className="w-display text-[44px] leading-[.95]">{Math.round(w.temp)}°</span>
        <span className="min-w-0 flex-1 pt-0.5 text-[13px] leading-snug"><span className="block truncate font-medium">{w.place}</span><span className="w-muted block truncate">{words[w.sky]}, feels {Math.round(w.feels)}°</span></span>
        <Icon size={30} strokeWidth={1.5} style={{ color: 'var(--w-accent2)' }} />
      </div>
      {(error || old) && <p className="text-[12px]" style={{ color: 'var(--w-accent2)' }}>Last updated {new Date(w.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</p>}
      {opt.forecast && widget.h >= 150 && (
        <div className="flex justify-between text-center text-[12px]">
          {w.days.map(d => { const I = sky(d.sky, true); return <span key={d.date} className="tnum"><span className="w-muted block">{new Date(d.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' })}</span><I size={17} strokeWidth={1.6} className="mx-auto my-1" />{Math.round(d.max)}° <span className="w-muted">{Math.round(d.min)}°</span></span> })}
        </div>
      )}
    </div>
  )
}

export function Graph({ values, max = 100, color = 'var(--w-accent)', className }: { values: number[]; max?: number; color?: string; className?: string }) {
  const n = 40, pts = values.slice(-n), x0 = n - pts.length
  const line = pts.map((v, i) => `${((i + x0) / (n - 1)) * 100},${30 - Math.min(1, v / (max || 1)) * 28}`).join(' ')
  return <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={className} aria-hidden>{pts.length > 1 && <><polygon points={`${(x0 / (n - 1)) * 100},30 ${line} 100,30`} fill={color} opacity=".16" /><polyline points={line} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></>}</svg>
}

export function SystemW({ widget, opt }: WidgetProps) {
  const { stats: s, history, error } = useStats(widget.refresh || 2)
  if (!s) return <Note text={error ?? 'Reading system'} />
  const mem = (s.mem_used / s.mem_total) * 100
  const line = (name: string, pct: number, detail: string) => <div><div className="mb-1 flex justify-between text-[13px]"><span>{name}</span><span className="tnum"><span className="w-muted">{detail}</span> {Math.round(pct)}%</span></div><div className="w-track"><i style={{ width: `${pct}%` }} /></div></div>
  return (
    <div className="w-body justify-between gap-3">
      {line('Processor', s.cpu, '')}{line('Memory', mem, `${bytes(s.mem_used)} of ${bytes(s.mem_total, 0)}`)}
      {opt.graph && widget.h >= 150 && <Graph values={history.map(h => h.cpu)} className="min-h-0 w-full flex-1" />}
    </div>
  )
}

export function NetworkW({ widget }: WidgetProps) {
  const { stats: s, history, error } = useStats(widget.refresh || 2)
  if (!s) return <Note text={error ?? 'Reading network'} />
  const peak = Math.max(50_000, ...history.flatMap(h => [h.down ?? 0, h.up ?? 0]))
  return (
    <div className="w-body gap-2">
      <div className="flex justify-between gap-3 text-[13px]"><span className="truncate font-medium">{s.connection ? (s.connection.online ? s.connection.name || 'Connected' : 'Offline') : 'Connection name unavailable'}</span></div>
      <div className="flex gap-5 text-[13px] tnum"><span><span style={{ color: 'var(--w-accent)' }}>Down</span> {speed(s.down)}</span><span><span style={{ color: 'var(--w-accent2)' }}>Up</span> {speed(s.up)}</span></div>
      {widget.h >= 110 && <div className="relative min-h-0 flex-1"><Graph values={history.map(h => h.down ?? 0)} max={peak} className="absolute inset-0 size-full" /><Graph values={history.map(h => h.up ?? 0)} max={peak} color="var(--w-accent2)" className="absolute inset-0 size-full" /></div>}
    </div>
  )
}

export function StorageW({ widget }: WidgetProps) {
  const { data, error } = usePoll(() => call('system_disks'), widget.refresh || 60)
  if (!data) return <Note text={error ?? 'Reading drives'} />
  return (
    <div className="w-body gap-3 overflow-y-auto">
      {data.map(d => { const used = ((d.total - d.free) / d.total) * 100; return <div key={d.mount}><div className="mb-1 flex justify-between gap-2 text-[13px]"><span className="truncate">{d.mount.replace(/\\$/, '')} {d.name && <span className="w-muted">{d.name}</span>}</span><span className="w-muted shrink-0 tnum">{bytes(d.free)} free</span></div><div className="w-track"><i style={{ width: `${used}%`, background: used > 90 ? 'var(--w-accent2)' : undefined }} /></div></div> })}
    </div>
  )
}
