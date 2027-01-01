import { getCurrentWindow } from '@tauri-apps/api/window'
import { AnimatePresence, motion } from 'framer-motion'
import { Calendar, FolderSearch, Image, Minus, Monitor, Palette, PanelBottom, Search, Settings2, SlidersHorizontal, Square, SquarePen, X, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { Button, cx, spring } from '@/components/ui'
import { call, useEvent } from '@/services/ipc'
import { toast, useApp } from '@/stores/app'
import { useNav, type PageId } from '@/stores/nav'
import { Boundary } from './Boundary'
import { Terms, TERMS_VERSION } from './Terms'
import { UpdatePrompt } from './UpdatePrompt'
import { Welcome } from './Welcome'
import { DesktopPage } from '@/pages/DesktopPage'

const pages = {
  desktop: DesktopPage,
  wallpapers: lazy(() => import('@/pages/WallpapersPage')), dock: lazy(() => import('@/pages/DockPage')), themes: lazy(() => import('@/pages/ThemesPage')),
  planner: lazy(() => import('@/pages/PlannerPage')), files: lazy(() => import('@/pages/FilesPage')), canvas: lazy(() => import('@/pages/CanvasPage')),
  system: lazy(() => import('@/pages/SystemPage')), settings: lazy(() => import('@/pages/SettingsPage')),
}
const nav: [PageId, string, LucideIcon][][] = [
  [['desktop', 'Desktop', Monitor], ['wallpapers', 'Wallpapers', Image], ['dock', 'Dock', PanelBottom], ['themes', 'Themes', Palette]],
  [['planner', 'Planner', Calendar], ['files', 'Files and clipboard', FolderSearch], ['canvas', 'Canvas', SquarePen], ['system', 'System', SlidersHorizontal]],
]

export default function App() {
  const { page, sub, go } = useNav()
  const onboarded = useApp(s => s.settings.onboarded)
  const accepted = useApp(s => s.settings.terms_accepted >= TERMS_VERSION)
  useEvent('navigate', go)
  useEffect(() => { if (onboarded && accepted) call('hotkey_error').then(e => { if (e) toast(`${e} Choose another search shortcut in Settings, General.`, true) }, () => {}) }, [onboarded, accepted])
  const View = pages[page]
  const item = ([id, label, Icon]: [PageId, string, LucideIcon]) => (
    <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)} className={cx('relative flex h-9 w-full items-center gap-3 rounded-control px-3 text-left text-sm transition-colors', page === id ? 'text-ink' : 'text-muted hover:text-ink')}>
      {page === id && <motion.span layoutId="nav" transition={spring} className="absolute inset-0 rounded-control bg-fill2" />}
      <Icon className={cx('relative size-[17px]', page === id && 'text-accent')} strokeWidth={1.8} /><span className="relative">{label}</span>
    </button>
  )
  return (
    <div className="flex h-screen flex-col bg-canvas/85 text-ink">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="flex w-[212px] shrink-0 flex-col gap-5 px-3 pb-4">
          <Button onClick={() => call('palette_toggle')} icon={<Search />} className="!justify-start text-muted">Search</Button>
          {nav.map((g, i) => <div key={i} className="flex flex-col gap-0.5">{g.map(item)}</div>)}
          <div className="mt-auto">{item(['settings', 'Settings', Settings2])}</div>
        </nav>
        <main className="min-w-0 flex-1 overflow-hidden rounded-tl-panel border-t border-l border-line bg-panel/60 pt-5">
          <Boundary key={page === 'settings' ? page + sub : page}><Suspense fallback={null}><View /></Suspense></Boundary>
        </main>
      </div>
      <Toasts />
      {!accepted ? <Terms /> : !onboarded ? <Welcome /> : <UpdatePrompt />}
    </div>
  )
}

function TitleBar() {
  const w = getCurrentWindow()
  const b = 'grid h-9 w-11 place-items-center text-muted transition-colors [&_svg]:size-3.5'
  return (
    <div data-tauri-drag-region className="flex h-11 shrink-0 items-start">
      <div data-tauri-drag-region className="flex h-full flex-1 items-center gap-2.5 pl-5"><Mark /><span className="pointer-events-none display text-base font-semibold">Tessera</span></div>
      <button aria-label="Minimise" className={cx(b, 'hover:bg-fill2 hover:text-ink')} onClick={() => w.minimize()}><Minus /></button>
      <button aria-label="Maximise" className={cx(b, 'hover:bg-fill2 hover:text-ink')} onClick={() => w.toggleMaximize()}><Square /></button>
      <button aria-label="Close" className={cx(b, 'hover:bg-[#c42b1c] hover:text-white')} onClick={() => w.close()}><X className="!size-4" /></button>
    </div>
  )
}
export const Mark = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden className="pointer-events-none"><path fill="var(--text)" d="M0 0h33v14H0z" /><path fill="var(--accent)" d="M37 0h19v33H37z" /><path fill="var(--accent2)" d="M0 18h14v38H0z" /><path fill="var(--accent)" opacity=".6" d="M18 18h15v15H18z" /><path fill="var(--text)" opacity=".5" d="M18 37h38v19H18z" /></svg>
)

function Toasts() {
  const toasts = useApp(s => s.toasts)
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed right-6 bottom-6 z-[60] flex w-80 flex-col items-end gap-2">
      <AnimatePresence>{toasts.map(t => <motion.p key={t.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cx('rounded-card bg-panel px-4 py-2.5 text-sm shadow-float', t.bad && 'border-l-3 border-bad')}>{t.text}</motion.p>)}</AnimatePresence>
    </div>
  )
}
