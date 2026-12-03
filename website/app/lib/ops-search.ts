// Records each search suggestion served by /api/search-suggest on the production
// health dashboard (Suggestions p50/p95/p99): total time, per-query time and
// result counts. Sent to the API's /ops/search with CRON_SECRET from next/server
// after(), so the shopper gets results first. Never throws.
import type { NextRequest } from 'next/server'

const API = (process.env.OPS_API_URL || process.env.BACKEND_URL || 'https://api.livekaart.com').replace(/\/$/, '')

export type SearchTiming = {
  ms: number; results: number; pf: number; df: number
  products_ms?: number; deals_ms?: number; stores_ms?: number; q?: string
}

// Same rules as backend/ops/middleware.py platform_from: the app calls this
// route too, so the platform comes from its header or its user agent.
export function platformOf(req: NextRequest): 'web' | 'ios' | 'android' {
  const c = (req.headers.get('x-lk-client') || '').toLowerCase()
  if (c.startsWith('ios')) return 'ios'
  if (c.startsWith('android')) return 'android'
  const ua = req.headers.get('user-agent') || ''
  if (ua.includes('okhttp') || (ua.includes('Android') && !ua.includes('Mozilla'))) return 'android'
  if (ua.includes('CFNetwork') || ua.includes('Darwin')) return 'ios'
  return 'web'
}

export async function reportSearch(req: NextRequest, t: SearchTiming): Promise<void> {
  const secret = process.env.CRON_SECRET
  if (!secret) return
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 2000)
  try {
    await fetch(`${API}/ops/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ searches: [{ ...t, source: platformOf(req), session: req.headers.get('x-lk-session') || undefined }] }),
      signal: ctl.signal,
    })
  } catch {
    // monitoring must never break search
  } finally {
    clearTimeout(timer)
  }
}
