import { create } from 'zustand'
export type PageId = 'desktop' | 'wallpapers' | 'dock' | 'themes' | 'planner' | 'files' | 'canvas' | 'system' | 'settings'
export const pages: PageId[] = ['desktop', 'wallpapers', 'dock', 'themes', 'planner', 'files', 'canvas', 'system', 'settings']
interface Nav { page: PageId; /** settings section, or selected widget id */ sub: string; go: (to: string) => void }
/** Targets look like "settings:privacy" or "desktop:<widget id>". */
export const useNav = create<Nav>(set => ({
  page: 'desktop', sub: '',
  go: to => { const [p, sub = ''] = to.split(':'); if (pages.includes(p as PageId)) set({ page: p as PageId, sub }) },
}))
