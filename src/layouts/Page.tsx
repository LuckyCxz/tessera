import type { ReactNode } from 'react'
import { cx } from '@/components/ui'

/** Every page: a title line, a workspace, and optionally a settings panel for what is selected. */
export function Page({ title, actions, panel, children, flush }: { title: string; actions?: ReactNode; panel?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <div className="flex h-full min-w-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-7 pb-3"><h1 className="display text-2xl font-semibold">{title}</h1><div className="flex flex-wrap items-center gap-2">{actions}</div></header>
        <div className={cx('min-h-0 flex-1', flush ? 'overflow-hidden' : 'overflow-y-auto px-7 pt-1.5 pb-8')}>{children}</div>
      </div>
      {panel && <aside className="w-[296px] shrink-0 overflow-y-auto border-l border-line px-5 pb-6">{panel}</aside>}
    </div>
  )
}
