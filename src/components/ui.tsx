import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export const spring = { type: 'spring', stiffness: 420, damping: 36 } as const

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: 'primary' | 'soft' | 'ghost' | 'danger'; icon?: ReactNode }
export function Button({ kind = 'soft', icon, children, className, ...p }: BtnProps) {
  return (
    <button type="button" {...p} className={cx(
      'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-control px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none [&_svg]:size-4',
      kind === 'primary' && 'bg-accent text-on-accent hover:brightness-110 active:brightness-95',
      kind === 'soft' && 'bg-fill hover:bg-fill2 active:bg-fill', kind === 'ghost' && 'text-muted hover:bg-fill hover:text-ink',
      kind === 'danger' && 'bg-bad/15 text-bad hover:bg-bad/25', className)}>{icon}{children}</button>
  )
}
export function IconButton({ label, children, className, active, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active} {...p} className={cx('grid size-8 shrink-0 place-items-center rounded-control transition-colors duration-150 disabled:opacity-35 disabled:pointer-events-none [&_svg]:size-4', active ? 'bg-accent text-on-accent' : 'text-muted hover:bg-fill2 hover:text-ink', className)}>{children}</button>
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={cx('relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40', on ? 'bg-accent' : 'bg-fill2')}>
      <span className={cx('absolute top-[3px] left-[3px] size-4 rounded-full transition-transform duration-200 ease-out', on ? 'translate-x-4 bg-on-accent' : 'bg-ink/80')} />
    </button>
  )
}

interface SliderProps { value: number; min: number; max: number; step?: number; label: string; onChange: (v: number) => void; format?: (v: number) => string; disabled?: boolean; /** call only when released */ lazy?: boolean }
export function Slider({ value, min, max, step = 1, label, onChange, format, disabled, lazy = true }: SliderProps) {
  const [v, set] = useState(value)
  const held = useRef(false)
  useEffect(() => { if (!held.current) set(value) }, [value])
  const done = () => { if (held.current) { held.current = false; if (lazy) onChange(v) } }
  return (
    <span className="flex w-full min-w-0 items-center gap-3">
      <input type="range" aria-label={label} {...{ min, max, step, disabled }} value={v} style={{ '--p': `${((v - min) / (max - min)) * 100}%` } as never}
        onPointerDown={() => { held.current = true }} onPointerUp={done} onBlur={done}
        onChange={e => { const n = +e.target.value; set(n); if (!lazy || !held.current) onChange(n) }} />
      {format && <span className="w-14 shrink-0 text-right text-sm text-muted tnum">{format(v)}</span>}
    </span>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  const id = useId()
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-control bg-fill p-0.5">
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)} className={cx('relative h-7 rounded-[6px] px-3 text-sm transition-colors', o.value === value ? 'text-ink' : 'text-muted hover:text-ink')}>
          {o.value === value && <motion.span layoutId={id} transition={spring} className="absolute inset-0 rounded-[6px] bg-fill2 shadow-raise" />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Select<T extends string>({ value, options, onChange, label, className }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <span className={cx('relative inline-flex shrink-0', className)}>
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value as T)} className="h-8 w-full appearance-none rounded-control bg-fill pr-8 pl-3 text-sm hover:bg-fill2 [&>option]:bg-panel [&>option]:text-ink">
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute top-2 right-2.5 size-4 text-muted" />
    </span>
  )
}

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx('h-8 w-full min-w-0 rounded-control bg-fill px-3 text-sm outline-none transition-shadow placeholder:text-muted focus:ring-2 focus:ring-accent', className)} />
}
/** Saves on blur or Enter, so half-typed values never reach the backend. */
export function LazyInput({ value, onCommit, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { value: string; onCommit: (v: string) => void }) {
  const [v, set] = useState(value)
  useEffect(() => set(value), [value])
  return <Input {...p} value={v} onChange={e => set(e.target.value)} onBlur={() => v !== value && onCommit(v)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
export function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="relative block size-8 shrink-0 overflow-hidden rounded-control ring-1 ring-line ring-inset" style={{ background: value }} title={label}>
      <input type="color" aria-label={label} value={value} onChange={e => onChange(e.target.value)} className="absolute inset-0 size-full opacity-0" />
    </label>
  )
}

/** One setting: text on the left, control on the right. */
export function Row({ title, hint, children, wide }: { title: string; hint?: ReactNode; children?: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-12 items-center gap-6 py-2">
      <div className="min-w-0 flex-1"><div className="text-base">{title}</div>{hint && <div className="mt-0.5 max-w-[56ch] text-sm text-muted">{hint}</div>}</div>
      <div className={cx('flex items-center justify-end gap-2', wide ? 'w-72' : 'max-w-[60%]')}>{children}</div>
    </div>
  )
}
export function Group({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-8">
      {(title || action) && <div className="mb-1 flex min-h-8 items-center justify-between"><h3 className="text-lg font-semibold">{title}</h3>{action}</div>}
      <div className="divide-y divide-line">{children}</div>
    </section>
  )
}
export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">{icon && <div className="mb-1 text-muted [&_svg]:size-7">{icon}</div>}<p className="font-medium">{title}</p>{children && <div className="max-w-[44ch] text-sm text-muted">{children}</div>}</div>
}

export function Modal({ open, onClose, title, children, width = 480, footer, closable = true }: { closable?: boolean; open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button,input,select,textarea')].filter(x => !x.hasAttribute('disabled'))
        const edge = e.shiftKey ? f[0] : f.at(-1)
        if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0])?.focus() }
      }
    }
    addEventListener('keydown', key, true)
    return () => { removeEventListener('keydown', key, true); back?.focus() }
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} onPointerDown={e => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} role="dialog" aria-modal aria-label={title} tabIndex={-1} style={{ width }} className="flex max-h-[calc(100vh-4rem)] max-w-full flex-col rounded-panel bg-panel shadow-float outline-none" initial={{ scale: 0.97, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.98 }} transition={spring}>
            <div className="flex items-center justify-between py-3 pr-3 pl-5"><h2 className="display text-xl font-semibold">{title}</h2>{closable && <IconButton label="Close" onClick={onClose}><X /></IconButton>}</div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Asks before anything that cannot be undone. */
export function useConfirm() {
  const [q, set] = useState<{ title: string; text: string; yes: string; go: () => void } | null>(null)
  const node = (
    <Modal open={!!q} onClose={() => set(null)} title={q?.title ?? ''} width={420} footer={<><Button onClick={() => set(null)}>Cancel</Button><Button kind="danger" onClick={() => { q?.go(); set(null) }}>{q?.yes}</Button></>}><p className="text-muted">{q?.text}</p></Modal>
  )
  return [node, (title: string, text: string, yes: string, go: () => void) => set({ title, text, yes, go })] as const
}

/** Small text prompt used for naming things. */
export function useNamePrompt() {
  const [q, set] = useState<{ title: string; yes: string; go: (v: string) => void } | null>(null)
  const [v, setV] = useState('')
  const ok = () => { if (v.trim()) { q?.go(v.trim()); set(null) } }
  const node = (
    <Modal open={!!q} onClose={() => set(null)} title={q?.title ?? ''} width={400} footer={<><Button onClick={() => set(null)}>Cancel</Button><Button kind="primary" disabled={!v.trim()} onClick={ok}>{q?.yes}</Button></>}>
      <Input autoFocus aria-label="Name" placeholder="Name" maxLength={60} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === 'Enter' && ok()} />
    </Modal>
  )
  return [node, (title: string, yes: string, go: (v: string) => void, initial = '') => { setV(initial); set({ title, yes, go }) }] as const
}

export function Checkbox({ on, onChange, label, className }: { on: boolean; onChange: (v: boolean) => void; label: string; className?: string }) {
  return <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cx('grid size-[18px] shrink-0 place-items-center rounded-[5px] transition-colors', on ? 'bg-accent text-on-accent' : 'ring-[1.5px] ring-muted/70 ring-inset hover:ring-accent', className)}>{on && <Check className="size-3.5" strokeWidth={3} />}</button>
}
