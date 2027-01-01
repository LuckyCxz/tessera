import type { PointerEvent } from 'react'
import type { Guide } from './geometry'

export const ResizeHandle = ({ onPointerDown, always }: { onPointerDown: (e: PointerEvent) => void; always?: boolean }) => (
  <div data-nodrag onPointerDown={onPointerDown} title="Resize" className={`absolute right-0 bottom-0 size-5 cursor-nwse-resize transition-opacity ${always ? '' : 'opacity-0 group-hover:opacity-100'}`}>
    <svg viewBox="0 0 20 20" className="size-full" aria-hidden><path d="M16 9v1a6 6 0 0 1-6 6H9" fill="none" stroke="var(--w-accent)" strokeWidth="2.2" strokeLinecap="round" /></svg>
  </div>
)
export const Guides = ({ guides }: { guides: Guide[] }) => <>{guides.map(g => <i key={g.axis} className="pointer-events-none absolute z-20" style={{ background: 'var(--w-accent)', ...(g.axis === 'x' ? { left: g.at, top: 0, bottom: 0, width: 1 } : { top: g.at, left: 0, right: 0, height: 1 }) }} />)}</>
