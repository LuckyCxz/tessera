import { useMemo } from 'react'
import { asset } from '@/services/ipc'
import { scenes, still } from '@/features/wallpaper/scenes'
import { alpha } from '@/styles/theme'
import type { LibraryItem, Source, Theme } from '@/types'

/** A still picture of any wallpaper source. */
export function SourceThumb({ source, library, className }: { source: Source; library?: LibraryItem[]; className?: string }) {
  const src = useMemo(() => {
    if (source.type === 'scene') return still(source.scene, source.colors.length ? source.colors : scenes[source.scene]?.defaults ?? [], 480, 270)
    if (source.type === 'library') { const i = library?.find(l => l.id === source.id); return i?.thumb ? asset('library', i.thumb) : '' }
    return ''
  }, [source, library])
  const video = source.type === 'library' ? library?.find(l => l.id === source.id && l.kind === 'video') : undefined
  if (video) return <video src={asset('library', video.file) + '#t=1'} preload="metadata" muted className={`object-cover ${className}`} />
  return src ? <img src={src} alt="" draggable={false} className={`object-cover ${className}`} /> : <div className={`grid place-items-center bg-fill text-xs text-muted ${className}`}>{source.type === 'none' ? 'Windows wallpaper' : 'Missing'}</div>
}

/** The theme in miniature: its wallpaper, widget placement and dock, in its own colours. */
export function ThemeThumb({ theme: t, ratio = 16 / 9, library }: { theme: Theme; ratio?: number; library?: LibraryItem[] }) {
  const H = 1080, W = H * ratio, s = t.surface, d = t.dock
  const side = d.position === 'left' || d.position === 'right'
  const len = 6 * (d.icon_size + d.gap) + 16, thick = d.icon_size + 16
  const pos = { bottom: [W / 2 - len / 2, H - thick - 50], top: [W / 2 - len / 2, 14], left: [14, H / 2 - len / 2], right: [W - thick - 14, H / 2 - len / 2] }[d.position] ?? [0, 0]
  return (
    <div className="relative w-full overflow-hidden" style={{ aspectRatio: ratio }}>
      <SourceThumb source={t.wallpaper} library={library} className="absolute inset-0 size-full" />
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden>
        {t.widgets.map((w, i) => {
          const x = Math.min(w.x * W, W - w.w - 16), y = Math.min(w.y * H, H - w.h - 16)
          const bare = w.config.bare || s.style === 'bare', clock = w.kind === 'clock'
          const fam = ['Chakra Petch', 'VT323'].includes(t.typography.display) ? t.typography.display : t.typography.display + ' Variable'
          const anchor = { center: 'middle', right: 'end' }[w.config.align as string] ?? 'start'
          return <g key={i} transform={`translate(${x} ${y})`}>
            {!bare && <rect width={w.w} height={w.h} rx={s.radius} fill={alpha(s.style === 'outline' ? t.colors.base : t.colors.surface, Math.max(0.35, s.opacity))} stroke={alpha(s.style === 'outline' ? t.colors.accent : t.colors.text, s.border)} strokeWidth={2} />}
            {clock && w.config.variant === 'analog' ? <g stroke={t.colors.text} strokeWidth="5" strokeLinecap="round" fill="none" transform={`translate(${w.w / 2} ${w.h / 2})`}><circle r={w.h * 0.38} opacity=".4" /><path d="M0 0V-38M0 0L26 14" /></g>
              : clock ? <text x={anchor === 'middle' ? w.w / 2 : anchor === 'end' ? w.w : bare ? 0 : 20} y={w.h * 0.68} textAnchor={anchor as 'start'} fontFamily={fam} fontWeight={t.typography.weight} fontSize={w.h * 0.68} fill={t.colors.text}>10:09</text>
              : w.kind === 'text' ? <text x={anchor === 'middle' ? w.w / 2 : anchor === 'end' ? w.w - 10 : 20} y={w.h * 0.62} textAnchor={anchor as 'start'} fontFamily={fam} fontSize={Number(w.config.size ?? 24) * 1.1} fill={t.colors.text}>{String(w.config.text ?? '')}</text>
              : Array.from({ length: Math.min(6, Math.floor(w.h / 48)) }, (_, k) => <rect key={k} x="22" y={26 + k * 42} width={(w.w - 44) * [0.45, 0.9, 0.7, 0.82, 0.6, 0.75][k]} height="12" rx={Math.min(6, s.radius)} fill={k ? t.colors.muted : t.colors.accent} opacity={k ? 0.45 : 0.95} />)}
          </g>
        })}
        <g transform={`translate(${pos[0]} ${pos[1]})`}>
          <rect width={side ? thick : len} height={side ? len : thick} rx={d.radius} fill={alpha(d.background || t.colors.surface, d.opacity)} />
          {Array.from({ length: 6 }, (_, i) => <rect key={i} x={side ? 8 : 8 + i * (d.icon_size + d.gap)} y={side ? 8 + i * (d.icon_size + d.gap) : 8} width={d.icon_size} height={d.icon_size} rx={Math.min(d.icon_size * 0.26, d.radius)} fill={[t.colors.accent, t.colors.accent2, t.colors.muted][i % 3]} opacity=".85" />)}
        </g>
      </svg>
    </div>
  )
}
