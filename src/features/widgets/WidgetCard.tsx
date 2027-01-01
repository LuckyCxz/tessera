import { Component, memo, type CSSProperties, type ReactNode } from 'react'
import { call } from '@/services/ipc'
import type { Widget } from '@/types'
import { options, registry } from './registry'

/** A widget that throws shows a message in its own box; its neighbours keep running. */
class Guard extends Component<{ children: ReactNode; name: string }, { err: boolean }> {
  state = { err: false }
  static getDerivedStateFromError() { return { err: true } }
  render() {
    return this.state.err
      ? <div className="w-body items-center justify-center gap-2 text-[13px]"><span>{this.props.name} stopped working</span><button className="rounded-md px-3 py-1" style={{ background: 'var(--w-fill)' }} onClick={() => this.setState({ err: false })}>Restart widget</button></div>
      : this.props.children
  }
}

export interface Glass { image: string; /** size of the monitor in logical pixels */ w: number; h: number; blur: number }

/** One widget. `glass` is a blurred copy of the wallpaper, aligned so the card looks translucent. */
export const WidgetCard = memo(function WidgetCard({ widget, glass, onConfig }: { widget: Widget; glass?: Glass | null; onConfig?: (w: Widget) => void }) {
  const def = registry[widget.kind]
  const opt = { ...options(widget.kind), ...widget.config } as never as Record<string, never>
  const View = def.view
  const setOpt = (p: Record<string, unknown>) => { const next = { ...widget, config: { ...widget.config, ...p } }; onConfig ? onConfig(next) : call('widget_update', { widget: next }) }
  const back: CSSProperties | undefined = glass ? { backgroundImage: `url("${glass.image}")`, backgroundSize: `${glass.w}px ${glass.h}px`, backgroundPosition: `${-widget.x}px ${-widget.y}px` } : undefined
  return (
    <div className="w" data-bare={!!opt.bare} style={{ opacity: widget.opacity }}>
      <div className="w-back" style={{ background: glass ? 'none' : undefined }}>
        {glass && <><div className="absolute inset-0" style={back} /><div className="absolute inset-0" style={{ background: 'var(--w-bg)' }} /><div className="absolute inset-0 rounded-[inherit]" style={{ boxShadow: 'inset 0 1px 0 rgb(255 255 255 / .16)' }} /></>}
      </div>
      <Guard name={def.name}><View widget={widget} opt={opt} setOpt={setOpt} /></Guard>
    </div>
  )
})
