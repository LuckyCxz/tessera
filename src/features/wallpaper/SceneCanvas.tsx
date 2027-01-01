import { useEffect, useRef } from 'react'
import { painter, scenes } from './scenes'

interface Props { scene: string; colors: string[]; speed: number; fps: number; paused?: boolean; className?: string }

/** Draws a scene with a hard frame-rate cap. Speed 0 or paused means no frames at all. */
export function SceneCanvas({ scene, colors, speed, fps, paused, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const time = useRef(40)
  useEffect(() => {
    const host = ref.current!.parentElement!
    // A fresh canvas per setup: a lost WebGL context cannot be reused.
    const c = document.createElement('canvas')
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
    host.insertBefore(c, ref.current)
    const p = painter(c, scene, colors)
    const moving = speed > 0 && !paused
    const step = scenes[scene]?.step ?? 0
    // Blending only pays when several frames are shown for each one that is drawn.
    const show = () => { if (moving && (step / speed) * fps >= 2) p?.glide(time.current, step); else p?.draw(time.current) }
    const fit = () => {
      const k = (scenes[scene]?.res ?? 1) * Math.min(devicePixelRatio, 1.5)
      c.width = Math.max(2, Math.round(host.clientWidth * k)); c.height = Math.max(2, Math.round(host.clientHeight * k))
      show()
    }
    const ro = new ResizeObserver(fit)
    ro.observe(host)
    fit()
    const back = () => { if (!document.hidden) show() }
    document.addEventListener('visibilitychange', back)
    let timer = 0
    let last = performance.now()
    if (p && moving) timer = window.setInterval(() => {
      if (document.hidden) { last = performance.now(); return }
      const now = performance.now()
      time.current += Math.min(0.2, (now - last) / 1000) * speed
      last = now
      show()
    }, 1000 / fps)
    return () => { clearInterval(timer); ro.disconnect(); document.removeEventListener('visibilitychange', back); p?.dispose(); c.remove() }
  }, [scene, colors.join(), speed, fps, paused])
  return <span ref={ref as never} hidden className={className} />
}
