// Feature flags and staged rollouts, managed on /admin/ops (Flags tab).
// Usage in a client component:  if (await flag('new_compare_view')) { ... }
// The answer is fixed per browser tab, and which side the tab saw is recorded
// so the dashboard can compare every metric with the flag on and off.

const API = (process.env.NEXT_PUBLIC_API_URL || 'https://api.livekaart.com').replace(/\/$/, '')
let cache: Promise<Record<string, boolean>> | null = null
const seen = new Set<string>()

function sid(): string {
  try { let id = sessionStorage.getItem('lk_ops_sid'); if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('lk_ops_sid', id) } return id } catch { return 'no-storage' }
}

function load(): Promise<Record<string, boolean>> {
  if (!cache) {
    cache = fetch(`${API}/ops/flags?u=${encodeURIComponent(sid())}&p=web`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { flags: {} })).then(d => d.flags || {}).catch(() => ({}))
  }
  return cache
}

export async function flag(name: string): Promise<boolean> {
  const on = Boolean((await load())[name])
  if (!seen.has(name)) {
    seen.add(name)
    try {
      const body = JSON.stringify({ s: sid(), p: 'web', e: [{ k: 'flag', n: name, m: { on }, t: Date.now() }] })
      navigator.sendBeacon?.(`${API}/ops/beacon`, new Blob([body], { type: 'text/plain' }))
    } catch { /* flags must never break the page */ }
  }
  return on
}
