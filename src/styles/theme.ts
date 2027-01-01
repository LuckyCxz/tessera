import type { Appearance, Theme } from '@/types'

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
const hex = (c: number[]) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
export const mix = (a: string, b: string, t: number) => { const [x, y] = [rgb(a), rgb(b)]; return hex(x.map((v, i) => v + (y[i] - v) * t)) }
export const alpha = (c: string, a: number) => { const [r, g, b] = rgb(c); return `rgb(${r} ${g} ${b} / ${+a.toFixed(3)})` }

export function luminance(c: string) {
  const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** Nudges a colour toward black or white until it is readable on `bg`. */
export function readable(c: string, bg: string, min = 4.5) {
  const to = luminance(bg) > 0.35 ? '#000000' : '#ffffff'
  for (let t = 0; t <= 1; t += 0.08) { const m = mix(c, to, t); if (contrast(m, bg) >= min) return m }
  return to
}

const family = (f: string) => {
  const bundled = ['Chakra Petch', 'VT323'].includes(f) ? `'${f}'` : `'${f} Variable'`
  return `${bundled}, 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif`
}

/** Colours the app itself uses: the theme's palette, moved to the chosen light or dark mode. */
export function appPalette(t: Theme, mode: string, systemDark: boolean) {
  const light = mode === 'light' || (mode === 'system' && !systemDark)
  const c = t.colors
  const base = light ? (t.light ? c.base : mix(c.accent, '#f4f5f8', 0.92)) : t.light ? mix(c.text, '#0c0d12', 0.55) : c.base
  const text = light ? (t.light ? c.text : mix(c.base, '#14161d', 0.5)) : t.light ? '#eceef5' : c.text
  const panel = light ? '#ffffff' : t.light ? mix(base, '#ffffff', 0.07) : mix(c.surface, c.base, 0.25)
  return { light, base, panel, text, muted: readable(mix(text, base, 0.36), base), accent: readable(c.accent, panel, 3.4), accent2: c.accent2 }
}

/** Spring for a theme's motion: its feel sets the character, its speed the pace. */
export function motionOf(t: Theme, reduce = false) {
  const k = t.motion.speed
  if (reduce || k === 0) return { stiffness: 100000, damping: 1000, mass: 0.1 }
  const [stiffness, damping] = { soft: [300, 34], spring: [420, 22], snap: [900, 60] }[t.motion.feel] ?? [300, 34]
  return { stiffness: stiffness * k * k, damping: damping * k, mass: 0.6 }
}

export function applyTheme(t: Theme, a: Appearance, systemDark: boolean, el: HTMLElement = document.documentElement) {
  const p = appPalette(t, a.mode, systemDark)
  const set = (k: string, v: string) => el.style.setProperty(k, v)
  set('--base', p.base); set('--panel', p.panel); set('--text', p.text); set('--muted', p.muted)
  set('--accent', p.accent); set('--accent2', p.accent2)
  set('--on-accent', contrast(p.accent, '#ffffff') >= contrast(p.accent, '#10121a') ? '#ffffff' : '#10121a')
  set('--line', alpha(p.text, p.light ? 0.1 : 0.085)); set('--fill', alpha(p.text, p.light ? 0.05 : 0.06)); set('--fill2', alpha(p.text, p.light ? 0.09 : 0.11))
  set('--shade', p.light ? 'rgb(40 50 80 / .14)' : 'rgb(0 0 0 / .38)')
  set('--font-display', family(t.typography.display)); set('--font-body', family('Onest'))
  set('--motion', a.reduce_motion ? '0' : String(t.motion.speed))
  el.style.colorScheme = p.light ? 'light' : 'dark'
  el.style.fontSize = `${16 * a.scale}px`
  el.dataset.motion = a.reduce_motion ? 'off' : 'on'
  widgetVars(t, set)
}

/** Widgets keep the theme's own palette regardless of the app's light or dark mode. */
export function widgetVars(t: Theme, set: (k: string, v: string) => void) {
  const { colors: c, surface: s, typography: ty } = t
  const bg = s.style === 'solid' ? alpha(c.surface, s.opacity) : s.style === 'glass' ? alpha(c.surface, s.opacity) : s.style === 'outline' ? alpha(c.base, s.opacity) : 'transparent'
  set('--w-bg', bg); set('--w-text', c.text); set('--w-muted', c.muted); set('--w-accent', c.accent); set('--w-accent2', c.accent2)
  set('--w-line', alpha(s.style === 'outline' ? c.accent : c.text, s.border)); set('--w-fill', alpha(c.text, 0.1)); set('--w-radius', `${s.radius}px`)
  set('--w-shadow', s.shadow ? `0 ${Math.round(6 + 12 * s.shadow)}px ${Math.round(20 + 30 * s.shadow)}px rgb(0 0 0 / ${+(s.shadow * 0.7).toFixed(2)})` : 'none')
  set('--w-on', contrast(c.accent, '#ffffff') >= contrast(c.accent, '#10121a') ? '#ffffff' : '#10121a')
  set('--w-display', family(ty.display)); set('--w-body', family(ty.body)); set('--w-weight', String(ty.weight)); set('--w-tracking', `${ty.tracking}em`)
}
