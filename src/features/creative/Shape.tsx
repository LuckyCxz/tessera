import { asset } from '@/services/ipc'
import type { Element } from '@/types/creative'
import { filterOf, smooth } from './model'

/** Draws one element. `embed` maps files to data URLs for export. */
export function Shape({ e, embed }: { e: Element; embed?: Record<string, string> }) {
  const t = `translate(${e.x} ${e.y})${e.rot ? ` rotate(${e.rot} ${e.w / 2} ${e.h / 2})` : ''}`
  const body = (() => {
    switch (e.type) {
      case 'path': { const xs = e.points.map(p => p[0]), ys = e.points.map(p => p[1]); const sx = e.w / Math.max(1, Math.max(...xs)), sy = e.h / Math.max(1, Math.max(...ys)); return <path d={smooth(e.points.map(p => [p[0] * sx, p[1] * sy]))} fill="none" stroke={e.stroke} strokeWidth={e.width} strokeLinecap="round" strokeLinejoin="round" /> }
      case 'line': return <line x1={0} y1={e.up ? e.h : 0} x2={e.w} y2={e.up ? 0 : e.h} stroke={e.stroke} strokeWidth={e.width} strokeLinecap="round" />
      case 'rect': return <rect width={e.w} height={e.h} rx={e.radius} fill={e.fill} stroke={e.width ? e.stroke : 'none'} strokeWidth={e.width} />
      case 'ellipse': return <ellipse cx={e.w / 2} cy={e.h / 2} rx={e.w / 2} ry={e.h / 2} fill={e.fill} stroke={e.width ? e.stroke : 'none'} strokeWidth={e.width} />
      case 'text': return <text fill={e.fill} fontSize={e.size} fontFamily={e.font} fontWeight={e.bold ? 700 : 400}>{e.text.split('\n').map((l, i) => <tspan key={i} x={0} y={e.size * (0.9 + i * 1.25)}>{l || ' '}</tspan>)}</text>
      case 'image': return <image href={embed?.[e.file] ?? asset('creative', e.file)} width={e.w} height={e.h} preserveAspectRatio="none" style={{ filter: filterOf(e.fx) }} transform={e.fx.flip ? `translate(${e.w} 0) scale(-1 1)` : undefined} />
    }
  })()
  return <g transform={t} opacity={e.opacity}>{body}<rect width={e.w} height={Math.max(e.h, 8)} fill="transparent" /></g>
}
