import { AnimatePresence, motion } from 'framer-motion'
import { BatteryCharging, BatteryMedium, Bell, Mail, MessageCircle, Phone, Wifi, WifiOff, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { call, useEvent } from '@/services/ipc'
import { useNow, usePoll } from '@/hooks/useLive'
import { useApp } from '@/stores/app'
import { alpha } from '@/styles/theme'
import { Controls } from '@/features/media/MediaView'
import { useMedia } from '@/features/media/useMedia'
import type { Notice } from '@/types'

const ICON = { calls: Phone, messages: MessageCircle, email: Mail, reminders: Bell, other: Bell }

/** The bar at the top of the screen. Collapsed it shows status; notices and hover open it. */
export function OverlayView() {
  const { settings: { overlay: o, general }, theme } = useApp()
  const m = useMedia()
  const now = useNow(o.show_clock ? 10 : 60)
  const [queue, setQueue] = useState<Notice[]>([])
  const [hover, setHover] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const needStats = o.show_network || o.show_battery || o.show_system
  const { data: s } = usePoll(() => (needStats ? call('system_stats') : Promise.resolve(undefined)), needStats ? (o.show_system ? 3 : 15) : 0, [needStats])
  const notice = queue[0]

  useEvent('notice', n => setQueue(q => (q.some(x => x.id === n.id) ? q : n.category === 'calls' ? [n, ...q] : [...q, n].slice(-20))))
  useEffect(() => {
    if (!notice || hover) return
    const t = setTimeout(() => setQueue(q => q.slice(1)), (notice.category === 'calls' ? Math.max(20, o.duration) : o.duration) * 1000)
    return () => clearTimeout(t)
  }, [notice?.id, hover, o.duration])
  useEffect(() => {
    const send = () => { const r = box.current?.getBoundingClientRect(); if (r?.width) call('region_set', { rects: [{ x: r.left - 1, y: r.top - 1, w: r.width + 2, h: r.height + 2 }] }).catch(() => {}) }
    const ro = new ResizeObserver(send)
    if (box.current) ro.observe(box.current)
    send()
    addEventListener('resize', send)
    return () => { ro.disconnect(); removeEventListener('resize', send) }
  }, [o.position, o.margin])

  const media = o.show_media && m.available
  const Icon = notice ? ICON[notice.category] : Bell
  const open = !!notice || (hover && media)
  return (
    <div className="fixed inset-0 flex flex-col" style={{ paddingTop: o.margin, alignItems: { left: 'flex-start', right: 'flex-end', center: 'center' }[o.position], paddingInline: 12 }}>
      <motion.div ref={box} layout transition={{ type: 'spring', stiffness: 460, damping: 38 }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        className="max-w-full overflow-hidden text-sm" style={{ borderRadius: open ? 22 : 18, background: alpha(theme.light ? '#14161f' : theme.colors.base, o.opacity), color: '#f4f5fa' }}>
        <AnimatePresence mode="popLayout" initial={false}>
          {notice ? (
            <motion.div key={notice.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex w-[380px] items-start gap-3 p-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: notice.category === 'calls' ? '#3fbf78' : theme.colors.accent, color: '#10121a' }}><Icon size={18} /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-xs opacity-60">{notice.app}{queue.length > 1 && `, ${queue.length - 1} more`}</p><p className="truncate font-semibold">{notice.title}</p>{notice.body && <p className="line-clamp-3 opacity-80">{notice.body}</p>}</div>
              <button aria-label="Dismiss" className="opacity-50 hover:opacity-100" onClick={() => setQueue(q => q.slice(1))}><X size={16} /></button>
            </motion.div>
          ) : (
            <motion.div key="status" layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="flex h-9 items-center gap-3.5 px-4 whitespace-nowrap">
                {media && <span className="flex max-w-52 items-center gap-2">{m.artwork && <img src={m.artwork} alt="" className="size-5 rounded object-cover" />}<span className="truncate">{m.title}</span></span>}
                {o.message && <span className="max-w-60 truncate">{o.message}</span>}
                {o.show_clock && <span className="font-semibold tnum">{now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !general.clock_24h })}</span>}
                {o.show_system && s && <span className="opacity-80 tnum">CPU {Math.round(s.cpu)}%, RAM {Math.round((s.mem_used / s.mem_total) * 100)}%</span>}
                {o.show_network && s?.connection && (s.connection.online ? <Wifi size={15} aria-label="Online" /> : <WifiOff size={15} aria-label="Offline" />)}
                {o.show_battery && s?.battery && <span className="flex items-center gap-1 tnum">{s.battery.charging ? <BatteryCharging size={16} /> : <BatteryMedium size={16} />}{s.battery.percent}%</span>}
                {!media && !o.message && !o.show_clock && !o.show_system && !needStats && <Bell size={15} />}
              </div>
              {hover && media && <div className="flex w-[340px] items-center gap-3 px-4 pb-3">{m.artwork && <img src={m.artwork} alt="" className="size-14 rounded-lg object-cover" />}<div className="min-w-0 flex-1"><p className="truncate font-semibold">{m.title}</p><p className="truncate opacity-65">{m.artist}</p></div><Controls m={m} /></div>}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
