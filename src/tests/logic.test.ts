import { ago, startTab, type Tab } from '@/features/overlay/OverlayView'
// @ts-expect-error plain script without types
import { changelog } from '../../scripts/release-manifest.mjs'
// @ts-expect-error node is only available to tests
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { snapMove, snapResize } from '@/features/widgets/geometry'
import { widgetsOn } from '@/features/widgets/SurfaceView'
import { timeLeft } from '@/features/widgets/time'
import { cities, focusAt, spans, zoneTime } from '@/features/widgets/extra'
import { entries } from '@/features/dock/DockBar'
import { rank } from '@/features/palette/PaletteView'
import { activeLine } from '@/features/media/MediaView'
import { appName, NOTHING, positionAt } from '@/features/media/useMedia'
import { arrange, extract, noFx, pathElement, push, redo, undo } from '@/features/creative/model'
import { appPalette, contrast } from '@/styles/theme'
import { streak } from '@/pages/PlannerPage'
import builtin from '../../src-tauri/src/themes/builtin.json'
import type { Theme, Widget } from '@/types'

const B = { w: 1920, h: 1080 }, on = { enabled: true, grid: 8, distance: 10 }

describe('widget placement', () => {
  it('snaps to screen margins, neighbours and grid', () => {
    expect(snapMove({ x: 29, y: 300, w: 200, h: 100 }, [], B, on).box).toMatchObject({ x: 24, y: 304 })
    const next = snapMove({ x: 318, y: 103, w: 200, h: 100 }, [{ x: 100, y: 100, w: 200, h: 100 }], B, on)
    expect(next.box).toMatchObject({ x: 312, y: 100 })
    expect(next.guides).toHaveLength(2)
  })
  it('moves freely when snapping is off, but never fully off screen', () => {
    const o = { ...on, enabled: false }
    expect(snapMove({ x: 29, y: 301, w: 200, h: 100 }, [], B, o).box).toMatchObject({ x: 29, y: 301 })
    expect(snapMove({ x: 9000, y: -500, w: 200, h: 100 }, [], B, o).box).toMatchObject({ x: 1880, y: 0 })
  })
  it('keeps minimum sizes', () => expect(snapResize({ x: 0, y: 0, w: 10, h: 4000 }, { w: 120, h: 60 }, B, on)).toMatchObject({ w: 120, h: 1080 }))
  it('shows widgets from an unplugged display on the main one', () => {
    const w = (id: string, monitor: string) => ({ id, monitor, z: 0 }) as Widget
    const all = [w('a', ''), w('b', 'B'), w('c', 'gone')]
    const mons = [{ id: 'A', primary: true }, { id: 'B', primary: false }]
    expect(widgetsOn(all, 'A', mons).map(x => x.id)).toEqual(['a', 'c'])
    expect(widgetsOn(all, 'B', mons).map(x => x.id)).toEqual(['b'])
  })
})

describe('time widgets', () => {
  it('runs, pauses and finishes a focus timer from saved times', () => {
    const o = { work: 25, rest: 5 }
    expect(focusAt(o, 0)).toMatchObject({ phase: 'focus', left: 1_500_000, running: false, done: false })
    expect(focusAt({ ...o, ends: 61_000 }, 1000)).toMatchObject({ left: 60_000, running: true, done: false })
    expect(focusAt({ ...o, ends: 1000 }, 5000)).toMatchObject({ left: 0, running: false, done: true })
    expect(focusAt({ ...o, phase: 'break', ends: 0, paused: 9000 }, 5000)).toMatchObject({ phase: 'break', left: 9000, running: false, done: false })
  })
  it('tells the time and the day in other cities', () => {
    const now = new Date('2027-01-01T20:30:00Z')
    expect(zoneTime('Asia/Tokyo', now, true, 'Europe/Oslo')).toEqual({ time: '05:30', days: 1 })
    expect(zoneTime('America/New_York', now, true, 'Europe/Oslo')).toEqual({ time: '15:30', days: 0 })
    expect(zoneTime('America/Los_Angeles', new Date('2027-01-02T05:00:00Z'), true, 'Europe/Oslo').days).toBe(-1)
    for (const [z] of cities) if (z) expect(() => zoneTime(z, now, false)).not.toThrow()
  })
  it('measures how much time has passed', () => {
    const p = spans(new Date(2027, 0, 1, 12), true) // a Friday
    expect(p.day).toBeCloseTo(0.5); expect(p.week).toBeCloseTo(4.5 / 7); expect(p.month).toBeCloseTo(0.5 / 31); expect(p.year).toBeCloseTo(0.5 / 365)
  })
})

describe('media', () => {
  it('works out the position while playing and holds it while paused', () => {
    const m = { ...NOTHING, position_ms: 1000, duration_ms: 5000, at: 100 }
    expect(positionAt({ ...m, playing: true }, 1100)).toBe(2000)
    expect(positionAt({ ...m, playing: true }, 999999)).toBe(5000)
    expect(positionAt(m, 1100)).toBe(1000)
  })
  it('follows timed lyrics and ignores untimed ones', () => {
    expect(activeLine([{ ms: 0, text: 'a' }, { ms: 900, text: 'b' }], 1000)).toBe(1)
    expect(activeLine([{ ms: null, text: 'a' }], 1000)).toBe(-1)
  })
  it('names players', () => { expect(appName('Spotify.exe')).toBe('Spotify'); expect(appName('SpotifyAB.SpotifyMusic_zpd!Spotify')).toBe('Spotify') })
})

describe('search and planner', () => {
  it('ranks starts above middles', () => {
    expect(rank('Visual Studio Code', 'vis')).toBe(0)
    expect(rank('Visual Studio Code', 'code')).toBe(1)
    expect(rank('Visual Studio Code', 'vsc')).toBe(2)
    expect(rank('Visual Studio Code', 'zzz')).toBeUndefined()
  })
  it('counts streaks without punishing an unfinished today', () => {
    const today = new Date(2027, 0, 3)
    expect(streak(['2027-01-02', '2027-01-01', '2026-12-31', '2026-12-29'], today)).toBe(3)
    expect(streak(['2026-12-29'], today)).toBe(0)
  })
  it('formats time left', () => { expect(timeLeft(3_661_000)).toBe('01:01:01'); expect(timeLeft(90_000_000)).toBe('1d 01:00'); expect(timeLeft(-5)).toBe('00:00:00') })
})

describe('changelog', () => {
  it('turns the file into the list shown in the app', () => {
    const c = changelog(readFileSync('CHANGELOG.md', 'utf8'))
    expect(c.length).toBeGreaterThanOrEqual(3)
    for (const x of c) { expect(x.version).toMatch(/^\d+\.\d+\.\d+$/); expect(x.notes.length).toBeGreaterThan(0) }
  })
})

describe('dock', () => {
  const pin = (id: string) => ({ id, name: id, kind: 'path' as const, target: id, icon: null })
  const app = (target: string, item: string | null) => ({ item, name: target, icon: null, active: false, windows: [{ handle: 1, title: 't' }], kind: 'path' as const, target })
  it('puts running apps after pinned ones and never twice', () => {
    const list = entries([pin('a'), pin('b')], [app('a.exe', 'a'), app('x.exe', null)], true)
    expect(list.map(e => e.key)).toEqual(['a', 'b', 'gap', 'open:x.exe'])
    expect(list[0].open).toBeTruthy()
    expect(entries([pin('a')], [app('x.exe', null)], false).map(e => e.key)).toEqual(['a'])
  })
})

describe('canvas', () => {
  it('undoes and redoes', () => {
    let h = push(push({ past: [], now: 1, next: [] as number[] }, 2), 3)
    h = undo(h); expect(h.now).toBe(2); h = redo(h); expect(h.now).toBe(3); expect(undo(undo(undo(h))).now).toBe(1)
  })
  it('boxes freehand strokes', () => expect(pathElement([[10, 20], [30, 60]], '#000000', 2)).toMatchObject({ x: 10, y: 20, w: 20, h: 40 }))
  it('arranges images without overlap', () => {
    const img = (id: string, h: number) => ({ id, type: 'image' as const, x: 0, y: 0, w: 100, h, rot: 0, opacity: 1, file: id, fx: noFx })
    const { els } = arrange([img('a', 50), img('b', 150), img('c', 100), img('d', 80), img('e', 60)], 1000)
    for (const p of els) for (const q of els) if (p !== q) expect(p.x + p.w <= q.x + 0.01 || q.x + q.w <= p.x + 0.01 || p.y + p.h <= q.y + 0.01 || q.y + q.h <= p.y + 0.01).toBe(true)
  })
  it('extracts distinct colours', () => expect(extract(new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255]), 2)).toEqual(['#ff0000', '#0000ff']))
})

describe('themes stay readable', () => {
  for (const t of builtin as unknown as Theme[]) for (const mode of ['dark', 'light']) it(`${t.name} in ${mode} mode`, () => {
    const p = appPalette(t, mode, true)
    expect(contrast(p.text, p.base)).toBeGreaterThan(7)
    expect(contrast(p.text, p.panel)).toBeGreaterThan(7)
    expect(contrast(p.muted, p.base)).toBeGreaterThan(4.4)
    expect(contrast(p.accent, p.panel)).toBeGreaterThan(3.3)
  })
})

it('the notch opens on what matters most', () => {
  const all: Tab[] = ['music', 'notices', 'reminders']
  expect(startTab(all, 2, true, 'music')).toBe('notices')
  expect(startTab(all, 0, true, 'reminders')).toBe('reminders')
  expect(startTab(all, 0, true, null)).toBe('music')
  expect(startTab(all, 0, false, null)).toBe('notices')
  expect(startTab([], 0, true, null)).toBeUndefined()
  expect([ago(0, 30e3), ago(0, 300e3), ago(0, 7200e3), ago(0, 2 * 86400e3)]).toEqual(['now', '5 min', '2 h', '2 d'])
})
