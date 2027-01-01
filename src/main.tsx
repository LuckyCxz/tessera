import { MotionConfig } from 'framer-motion'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { init, useApp } from '@/stores/app'
import { Boundary } from '@/app/Boundary'
import '@/styles/index.css'

const App = lazy(() => import('@/app/App'))
const SurfaceView = lazy(() => import('@/features/widgets/SurfaceView').then(m => ({ default: m.SurfaceView })))
const WallpaperView = lazy(() => import('@/features/wallpaper/WallpaperView').then(m => ({ default: m.WallpaperView })))
const DockView = lazy(() => import('@/features/dock/DockView').then(m => ({ default: m.DockView })))
const MediaView = lazy(() => import('@/features/media/MediaView').then(m => ({ default: m.MediaView })))
const OverlayView = lazy(() => import('@/features/overlay/OverlayView').then(m => ({ default: m.OverlayView })))
const PaletteView = lazy(() => import('@/features/palette/PaletteView').then(m => ({ default: m.PaletteView })))

const q = new URLSearchParams(location.search)
const view = q.get('view')
const monitor = q.get('monitor') ?? ''

/** One bundle, several windows: the query string says which one this is. */
function Root() {
  const ready = useApp(s => s.ready)
  const fatal = useApp(s => s.fatal)
  const reduce = useApp(s => s.settings?.appearance.reduce_motion)
  if (fatal && !view) return <div className="grid h-screen place-items-center bg-neutral-900 p-10 text-center text-neutral-100"><div><p className="mb-2 text-lg font-semibold">Tessera could not load its data</p><p className="opacity-70">{fatal}</p></div></div>
  if (!ready) return null
  return <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>{pick()}</MotionConfig>
}
function pick() {
  switch (view) {
    case 'surface': return <SurfaceView monitor={monitor} />
    case 'wallpaper': return <WallpaperView monitor={monitor} />
    case 'dock': return <DockView />
    case 'media': return <MediaView />
    case 'overlay': return <OverlayView />
    case 'palette': return <PaletteView />
    default: return <App />
  }
}

// Desktop windows should not behave like web pages.
addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault() })
init()
createRoot(document.getElementById('root')!).render(<StrictMode><Boundary silent={!!view}><Suspense fallback={null}><Root /></Suspense></Boundary></StrictMode>)
