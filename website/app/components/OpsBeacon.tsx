'use client'

// Real-user monitoring for the production health dashboard (/admin/ops).
// Records page views, Core Web Vitals, browser errors, every API call to the
// three backends (api.livekaart.com, livekaart.com/api, Supabase), voice
// timings and directions/call taps. Sends batches to api.livekaart.com/ops/beacon.
//
// Observes only: it wraps fetch and SpeechRecognition without changing what
// they do, and adds no headers to any request. No personal data: a random id
// per browser tab, page paths (ids replaced), timings and error messages.
// Admin pages are not tracked, so the dashboard's own polling is not counted.

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useReportWebVitals } from 'next/web-vitals'

const API = (process.env.NEXT_PUBLIC_API_URL || 'https://api.livekaart.com').replace(/\/$/, '')
const ENDPOINT = `${API}/ops/beacon`
// Which website deployment this tab is running, so the dashboard can draw release lines.
const DEPLOY = process.env.NEXT_PUBLIC_DEPLOY_ID || ''
type Ev = { k: string; n?: string; p?: string; st?: number; d?: number; v?: number; m?: Record<string, unknown>; t: number }

let queue: Ev[] = []
let installed = false
const voice = { start: 0, end: 0, pendingUntil: 0 }

function sid() {
  try {
    let id = sessionStorage.getItem('lk_ops_sid')
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('lk_ops_sid', id) }
    return id
  } catch { return 'no-storage' }
}

const tracked = () => typeof window !== 'undefined' && !window.location.pathname.startsWith('/admin')

function push(e: Omit<Ev, 't'>) {
  if (!tracked()) return
  queue.push({ ...e, t: Date.now() })
  if (queue.length >= 40) flush()
}

function flush() {
  if (!queue.length) return
  const body = JSON.stringify({ s: sid(), p: 'web', d: DEPLOY || undefined, e: queue.splice(0, 60) })
  try {
    // text/plain keeps this a simple request: no CORS preflight
    const blob = new Blob([body], { type: 'text/plain' })
    if (!(navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, blob))) {
      fetch(ENDPOINT, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {})
    }
  } catch { /* monitoring must never break the page */ }
}

const ID = /\/(?:[0-9a-fA-F-]{32,36}|\d+)(?=\/|$)/g
function classify(url: string): { backend: string; path: string } | null {
  try {
    const u = new URL(url, window.location.href)
    if (u.href.startsWith(ENDPOINT)) return null
    if (u.origin === API) return u.pathname.startsWith('/ops/') ? null : { backend: 'fastapi', path: u.pathname.replace(ID, '/{id}') }
    if (u.origin === window.location.origin && u.pathname.startsWith('/api/')) return { backend: 'next', path: u.pathname.replace(ID, '/{id}') }
    if (u.hostname.endsWith('.supabase.co')) return { backend: 'supabase', path: u.pathname.replace(ID, '/{id}') }
    return null
  } catch { return null }
}

function install() {
  if (installed || typeof window === 'undefined') return
  installed = true

  // Every API call: backend, route, status (0 = no answer), time.
  const orig = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const c = classify(url)
    if (!c) return orig(input, init)
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const t0 = performance.now()
    try {
      const res = await orig(input, init)
      const d = performance.now() - t0
      push({ k: 'fetch', n: c.backend, p: c.path, st: res.status, d, m: { m: method } })
      if (voice.pendingUntil > Date.now() && c.backend === 'fastapi' && c.path.startsWith('/chat')) {
        voice.pendingUntil = 0
        push({ k: 'voice', n: 'api_ms', v: d })
        if (voice.end) push({ k: 'voice', n: 'speech_to_answer', v: Date.now() - voice.end })
      }
      return res
    } catch (err) {
      push({ k: 'fetch', n: c.backend, p: c.path, st: 0, d: performance.now() - t0, m: { m: method, err: String(err).slice(0, 80) } })
      throw err
    }
  }

  // Browser errors
  window.addEventListener('error', (e) => push({ k: 'error', n: String(e.message || 'error').slice(0, 200), p: location.pathname.replace(ID, '/[id]') }))
  window.addEventListener('unhandledrejection', (e) =>
    push({ k: 'error', n: ('Unhandled: ' + String((e.reason && e.reason.message) || e.reason)).slice(0, 200), p: location.pathname.replace(ID, '/[id]') }))

  // Voice: listen to the page's own SpeechRecognition objects without replacing their handlers.
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  if (SR) {
    const Wrapped = function (this: any) {
      const r = new SR()
      r.addEventListener('start', () => { voice.start = Date.now(); voice.end = 0; push({ k: 'voice', n: 'session' }); push({ k: 'voice', n: 'mic_asked' }) })
      r.addEventListener('speechend', () => { voice.end = Date.now() })
      r.addEventListener('result', () => {
        const now = Date.now()
        if (!voice.end) voice.end = now
        push({ k: 'voice', n: 'asr_ms', v: now - voice.end })
        voice.pendingUntil = now + 5000
      })
      r.addEventListener('error', (e: any) => {
        if (e.error === 'no-speech') push({ k: 'voice', n: 'nothing_heard' })
        else if (e.error === 'not-allowed') push({ k: 'voice', n: 'mic_denied' })
        else push({ k: 'voice', n: 'asr_error', m: { e: String(e.error).slice(0, 40) } })
      })
      return r
    } as any
    Wrapped.prototype = SR.prototype
    try {
      if ((window as any).SpeechRecognition) (window as any).SpeechRecognition = Wrapped
      if ((window as any).webkitSpeechRecognition) (window as any).webkitSpeechRecognition = Wrapped
    } catch { /* read-only in some browsers: skip voice timing */ }
  }

  // Taps that take a shopper to a store: maps links and phone links.
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement)?.closest?.('a') as HTMLAnchorElement | null
    if (!a) return
    const href = a.getAttribute('href') || ''
    const store = (location.pathname.match(/\/store\/([0-9a-fA-F-]{36})/) || [])[1]
    if (/maps\.google|google\.com\/maps|maps\.apple|waze\.com/.test(href)) push({ k: 'action', n: 'directions', m: store ? { store } : undefined })
    else if (href.startsWith('tel:')) push({ k: 'action', n: 'call_store', m: store ? { store } : undefined })
  }, true)

  // Heartbeat for "people online", batched send every 5 s, and on leaving.
  setInterval(() => { if (document.visibilityState === 'visible') push({ k: 'beat' }) }, 15000)
  setInterval(flush, 5000)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
  window.addEventListener('pagehide', flush)
}

export default function OpsBeacon() {
  const pathname = usePathname()

  useReportWebVitals((metric) => {
    push({ k: 'vital', n: metric.name, v: metric.value, p: (pathname || '/').replace(ID, '/[id]') })
  })

  useEffect(() => { install(); push({ k: 'beat' }) }, [])

  useEffect(() => {
    if (!pathname) return
    const t0 = performance.now()
    // Keep store ids in page paths so the dashboard can show per-store views.
    requestAnimationFrame(() => requestAnimationFrame(() => push({ k: 'page', p: pathname, d: performance.now() - t0 })))
  }, [pathname])

  return null
}
