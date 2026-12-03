'use client'

// Production health, live. Admin only.
// Data: api.livekaart.com/ops/live (every second) and /ops/report (every minute),
// both of which check a Supabase login with the admin role (and two-factor if enrolled).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import Drill, { CHART_TO_METRIC, LIVE_TO_METRIC, metricFor, type DrillSpec } from './Drill'
import { FlagsView, IncidentsView, TelemetryView } from './OpsExtras'

const API = (process.env.NEXT_PUBLIC_API_URL || 'https://api.livekaart.com').replace(/\/$/, '')
const WINDOW = 180

type Status = 'ok' | 'warn' | 'bad' | 'off'
type Item = { label: string; value: string | number | null; unit: string; status: Status; target: string; note: string; live: string | null; cadence: string }
type Panel =
  | { type: 'table'; title: string; hint: string; cols: string[]; rows: (string | number | null)[][] }
  | { type: 'bars'; title: string; hint: string; rows: [string, number][]; unit?: string }
  | { type: 'cohort'; title: string; hint: string; rows: { cohort: string; users: number; weeks: (number | null)[] }[] }
  | { type: 'trace'; title: string; hint: string; spans: { label: string; kind: string; start: number; dur: number }[] }
type Tab = { id: string; title: string; items: Item[]; panels: Panel[] }
type Report = {
  generated_at: string; duration_ms: number; counts: Record<Status, number>; tabs: Tab[]
  overview: {
    surfaces: { name: string; where: string; tab: string; status: Status; facts: string[] }[]
    attention: { status: Status; label: string; value: string | number | null; unit: string; note: string; tab: string; tab_title: string }[]
    funnel: [string, number | null][]
    backends: { name: string; built: string; routes: number | null; live: string; handles: string; app: string; web: string }[]
  }
  checklist: { n: number; area: string; measure: string; status: Status; value: string | null; source: string; note: string }[]
  history: { created_at: string; summary: { counts?: Record<Status, number>; availability?: number | null; api_p95?: number | null } }[]
  alerts: { when: string; then: string }[]
  last_alert: { at: number; subject: string } | null
  recorder: { events_stored: number | null; oldest_event: string; dropped_in_this_instance: number; last_error: string | null }
  errors: Record<string, string>
}
type Sec = { t: number; [k: string]: number | null }
type Live = { server_time: number; seconds: Sec[]; now: Record<string, number | null>; incidents_open?: number }

const C = {
  bg: '#f6f8fa', card: '#ffffff', ink: '#1f2328', ink2: '#57606a', ink3: '#6e7781', ink4: '#8c959f', line: '#d0d7de', line2: '#eaeef2',
  brand: '#8b6e58', brandBg: '#f3ede8', blue: '#0969da', blueBg: '#ddf4ff', violet: '#8250df', teal: '#1b7c83',
}
const ST: Record<Status, { label: string; c: string; bg: string }> = {
  ok: { label: 'Green', c: '#1a7f37', bg: '#dafbe1' },
  warn: { label: 'Warning', c: '#9a6700', bg: '#fff8c5' },
  bad: { label: 'Block', c: '#cf222e', bg: '#ffebe9' },
  off: { label: 'Not measured', c: '#6e7781', bg: '#f6f8fa' },
}

// Metrics for the big live chart. `series` reads the per-second rows.
const METRICS: { id: string; name: string; unit: string; dec: number; target?: number; good: 'up' | 'down'; value: (s: Sec) => number | null; stack?: string[] }[] = [
  { id: 'calls', name: 'Everything: calls / s', unit: '', dec: 0, good: 'up', value: s => (s.api || 0) + (s.next || 0) + (s.supabase || 0), stack: ['api', 'next', 'supabase'] },
  { id: 'api', name: 'API calls / s', unit: '', dec: 0, good: 'up', value: s => s.api ?? 0 },
  { id: 'api_p95', name: 'API p95', unit: ' ms', dec: 0, target: 500, good: 'down', value: s => s.api_p95 ?? null },
  { id: 'api_err', name: 'API 5xx', unit: '%', dec: 2, target: 0.1, good: 'down', value: s => s.api_err ?? 0 },
  { id: 'fail', name: 'Failed calls from devices', unit: '', dec: 0, good: 'down', value: s => s.fetch_fail ?? 0 },
  { id: 'searches', name: 'Searches / s', unit: '', dec: 0, good: 'up', value: s => s.searches ?? 0 },
  { id: 'ai', name: 'AI calls / s', unit: '', dec: 0, good: 'up', value: s => s.ai ?? 0 },
  { id: 'views', name: 'Page and screen views / s', unit: '', dec: 0, good: 'up', value: s => s.views ?? 0 },
  { id: 'errors', name: 'App and browser errors / s', unit: '', dec: 0, good: 'down', value: s => s.errors ?? 0 },
  { id: 'voice', name: 'Voice: speech to audio', unit: ' ms', dec: 0, target: 800, good: 'down', value: s => s.voice_ms ?? null },
]
const STACK_COLORS: Record<string, string> = { api: C.blue, next: C.violet, supabase: C.teal }
const STACK_NAMES: Record<string, string> = { api: 'api.livekaart.com (server)', next: 'livekaart.com/api (from devices)', supabase: 'Supabase (from devices)' }

// Live numbers (rolling last 60 s) shown on cards that have `live` set.
const LIVE_FMT: Record<string, { label: string; unit: string; dec: number }> = {
  online: { label: 'online now', unit: '', dec: 0 }, searches_min: { label: 'searches last min', unit: '', dec: 0 },
  zero_result_pct: { label: 'zero results last min', unit: '%', dec: 1 }, ai_min: { label: 'AI calls last min', unit: '', dec: 0 },
  ai_invented: { label: 'invented last min', unit: '', dec: 0 }, ttft_p95: { label: 'first word p95 last min', unit: ' ms', dec: 0 },
  ai_cost_min: { label: 'AI spend last min', unit: ' USD', dec: 4 }, voice_min: { label: 'voice last min', unit: '', dec: 0 },
  voice_p50: { label: 'speech to audio last min', unit: ' ms', dec: 0 }, fetch_success_pct: { label: 'device calls OK last min', unit: '%', dec: 2 },
  js_errors_min: { label: 'errors last min', unit: '', dec: 0 }, views_min: { label: 'views last min', unit: '', dec: 0 },
  api_rps: { label: 'calls / s now', unit: '', dec: 1 }, api_p95: { label: 'p95 last min', unit: ' ms', dec: 0 },
  api_err_pct: { label: '5xx last min', unit: '%', dec: 2 }, availability_pct: { label: 'probes OK last min', unit: '%', dec: 1 },
  rps_next: { label: 'Next.js calls / s', unit: '', dec: 2 }, rps_supabase: { label: 'Supabase calls / s', unit: '', dec: 2 },
}

const fmt = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? '–' : v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
const showVal = (v: string | number | null, unit: string) =>
  v === null || v === undefined ? '—' : `${typeof v === 'number' ? v.toLocaleString() : v}${unit ? (unit.startsWith('%') || unit.startsWith('/') ? '' : ' ') + unit : ''}`

function Pill({ s }: { s: Status }) {
  return <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase', color: ST[s].c, background: ST[s].bg, borderRadius: 5, padding: '1px 6px', whiteSpace: 'nowrap' }}>{ST[s].label}</span>
}

function Spark({ data, color }: { data: (number | null)[]; color: string }) {
  const vals = data.map(v => (v === null ? NaN : v))
  const finite = vals.filter(v => !Number.isNaN(v))
  if (finite.length < 2) return <div style={{ height: 26 }} />
  const W = 200, H = 26
  const mn = Math.min(...finite), mx = Math.max(...finite), rg = mx - mn || 1
  const pts: string[] = []
  vals.forEach((v, i) => { if (!Number.isNaN(v)) pts.push(`${(i * (W - 4)) / (vals.length - 1) + 2},${H - 3 - ((v - mn) * (H - 6)) / rg}`) })
  const last = pts[pts.length - 1].split(',')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: '100%', height: 26, display: 'block' }} aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r={2.2} fill={color} />
    </svg>
  )
}

function BigChart({ secs, metric }: { secs: Sec[]; metric: (typeof METRICS)[number] }) {
  const W = 900, H = 230, L = 8, R = 70, T = 10, B = 26
  const n = secs.length
  if (n < 2) return <div style={{ height: 230, display: 'grid', placeItems: 'center', color: C.ink3, fontSize: 13 }}>Waiting for the first seconds of data…</div>
  const vals = secs.map(metric.value)
  const nums = vals.filter((v): v is number => v !== null)
  let mn = 0, mx = Math.max(1, ...nums, metric.target ?? 0)
  if (!metric.stack && nums.length) { mn = Math.max(0, Math.min(...nums, metric.target ?? Infinity) * 0.9) }
  mx = mx * 1.12
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1)
  const y = (v: number) => T + ((mx - v) * (H - T - B)) / (mx - mn || 1)
  const last = [...vals].reverse().find(v => v !== null) ?? null
  const grid = [0, 1, 2, 3].map(k => mn + ((mx - mn) * k) / 3)
  let layers: React.JSX.Element[] = []
  if (metric.stack) {
    const acc = new Array(n).fill(0)
    layers = metric.stack.map(key => {
      const lower = acc.slice()
      secs.forEach((s, i) => { acc[i] += (s[key] as number) || 0 })
      const top = acc.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      const bottom = lower.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).reverse()
      return <polygon key={key} points={[...top, ...bottom].join(' ')} fill={STACK_COLORS[key]} fillOpacity={0.35} stroke={STACK_COLORS[key]} strokeWidth={1} />
    })
  }
  const line = vals.map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(' ')
  const first = nums[0] ?? 0
  const good = metric.good === 'up' ? (last ?? 0) >= first : (last ?? 0) <= first
  const col = metric.stack ? C.ink : good ? ST.ok.c : ST.bad.c
  const labels: [number, string][] = [[0, `${Math.round(n / 60)} min ago`], [Math.floor(n / 3), ''], [Math.floor((2 * n) / 3), ''], [n - 1, 'now']]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={`${metric.name}, live`}>
      {grid.map((v, i) => (
        <g key={i}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={C.line2} />
          <text x={W - R + 6} y={y(v) + 4} fontSize={11} fill={C.ink3}>{fmt(v, metric.dec)}</text></g>
      ))}
      {metric.target !== undefined && (
        <g><line x1={L} x2={W - R} y1={y(metric.target)} y2={y(metric.target)} stroke={ST.warn.c} strokeDasharray="4 4" />
          <text x={L + 4} y={y(metric.target) - 5} fontSize={11} fill={ST.warn.c}>target {fmt(metric.target, metric.dec)}{metric.unit}</text></g>
      )}
      {layers}
      {!metric.stack && line && <polyline points={line} fill="none" stroke={col} strokeWidth={2} />}
      {metric.stack && <polyline points={line} fill="none" stroke={C.ink} strokeWidth={1.5} />}
      {last !== null && <circle cx={x(n - 1)} cy={y(last)} r={4} fill={col} />}
      {labels.map(([i, l]) => l && <text key={i} x={x(i)} y={H - 6} fontSize={11} fill={C.ink3} textAnchor={i === 0 ? 'start' : 'end'}>{l}</text>)}
    </svg>
  )
}

function PanelView({ p, onRow }: { p: Panel; onRow?: (i: number) => void }) {
  const box: React.CSSProperties = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px' }
  const head = (
    <>
      <h2 style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase', color: C.ink2, margin: '0 0 4px' }}>{p.title}</h2>
      {p.hint && <p style={{ fontSize: 12, color: C.ink3, margin: '0 0 10px' }}>{p.hint}</p>}
    </>
  )
  if (p.type === 'table') {
    return (
      <section style={box}>{head}
        {p.rows.length === 0 ? <p style={{ fontSize: 12.5, color: C.ink3, margin: 0 }}>No data yet.</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
              <thead><tr>{p.cols.map(c => <th key={c} style={th}>{c}</th>)}</tr></thead>
              <tbody>{p.rows.map((r, i) => <tr key={i} className={onRow ? 'lk-row' : undefined} tabIndex={onRow ? 0 : undefined} onClick={onRow ? () => onRow(i) : undefined} onKeyDown={onRow ? e => { if (e.key === 'Enter') onRow(i) } : undefined}>{r.map((v, j) => <td key={j} style={td}>{v === null || v === undefined ? '–' : String(v)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    )
  }
  if (p.type === 'bars') {
    const mx = Math.max(1, ...p.rows.map(r => r[1]))
    return (
      <section style={box}>{head}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {p.rows.map(([l, v]) => (
            <div key={l} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 80px', gap: 8, fontSize: 12.5, alignItems: 'center' }}>
              <div style={{ position: 'relative', padding: '3px 8px', borderRadius: 5, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                <i style={{ position: 'absolute', inset: 0, width: `${(v / mx) * 100}%`, background: C.blueBg }} />
                <span style={{ position: 'relative' }}>{l}</span>
              </div>
              <span style={{ textAlign: 'right', color: C.ink2, fontVariantNumeric: 'tabular-nums' }}>{v.toLocaleString()}{p.unit ? ` ${p.unit}` : ''}</span>
            </div>
          ))}
        </div>
      </section>
    )
  }
  if (p.type === 'cohort') {
    return (
      <section style={box}>{head}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
            <thead><tr>{['Signup week', 'Users', 'Week 1', 'Week 2', 'Week 3', 'Week 4'].map(c => <th key={c} style={th}>{c}</th>)}</tr></thead>
            <tbody>{p.rows.map(r => (
              <tr key={r.cohort}><td style={td}>{r.cohort}</td><td style={td}>{r.users}</td>
                {r.weeks.map((w, i) => <td key={i} style={{ ...td, textAlign: 'center', fontWeight: 700, background: w === null ? 'transparent' : `rgba(26,127,55,${(w / 100) * 0.85 + 0.05})`, color: w !== null && w > 50 ? '#fff' : C.ink }}>{w === null ? '–' : `${w}%`}</td>)}
              </tr>))}</tbody>
          </table>
        </div>
      </section>
    )
  }
  const total = Math.max(1, ...p.spans.map(s => s.start + s.dur))
  const colors: Record<string, string> = { app: C.violet, api: C.blue, ai: C.brand, db: C.teal }
  return (
    <section style={box}>{head}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
        {p.spans.map((s, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,260px) minmax(0,1fr) 70px', gap: 10, alignItems: 'center' }}>
            <span style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.label}</span>
            <div style={{ position: 'relative', height: 16, background: C.bg, borderRadius: 4 }}>
              <i style={{ position: 'absolute', top: 2, bottom: 2, borderRadius: 3, left: `${(s.start / total) * 100}%`, width: `${Math.max(0.6, (s.dur / total) * 100)}%`, background: colors[s.kind] || C.blue }} />
            </div>
            <span style={{ textAlign: 'right', color: C.ink2, fontVariantNumeric: 'tabular-nums' }}>{s.dur.toLocaleString()} ms</span>
          </div>
        ))}
      </div>
    </section>
  )
}
const th: React.CSSProperties = { textAlign: 'left', fontSize: 10.5, letterSpacing: 0.5, textTransform: 'uppercase', color: C.ink3, fontWeight: 700, padding: '6px 8px', borderBottom: `1px solid ${C.line}`, whiteSpace: 'nowrap', background: C.bg }
const td: React.CSSProperties = { padding: '7px 8px', borderBottom: `1px solid ${C.line2}`, verticalAlign: 'top' }

function Card({ i, now, hist }: { i: Item; now: Record<string, number | null> | null; hist: Record<string, (number | null)[]> }) {
  const lf = i.live ? LIVE_FMT[i.live] : null
  const liveVal = i.live && now ? now[i.live] : null
  return (
    <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: '11px 13px 11px 15px', display: 'flex', flexDirection: 'column', gap: 3, position: 'relative', overflow: 'hidden' }}>
      <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, background: ST[i.status].c }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12, color: C.ink2, fontWeight: 600 }}><span>{i.label}</span><Pill s={i.status} /></div>
      <div style={{ fontSize: i.status === 'off' ? 15 : 20, fontWeight: 850, color: i.status === 'off' ? C.ink4 : C.ink, fontVariantNumeric: 'tabular-nums', letterSpacing: -0.3, wordBreak: 'break-word' }}>{showVal(i.value, i.unit)}</div>
      {(i.target || i.note) && <div style={{ fontSize: 11, color: C.ink3, lineHeight: 1.45 }}>{i.target && <b style={{ color: C.ink2, fontWeight: 600 }}>Target {i.target}. </b>}{i.note}</div>}
      {lf && (
        <>
          <div style={{ fontSize: 11.5, color: C.ink2, marginTop: 2 }}><b style={{ color: C.ink, fontVariantNumeric: 'tabular-nums' }}>{fmt(liveVal, lf.dec)}{liveVal !== null && liveVal !== undefined ? lf.unit : ''}</b> {lf.label}</div>
          <Spark data={hist[i.live as string] || []} color={ST[i.status === 'off' ? 'ok' : i.status].c} />
        </>
      )}
      <span style={{ fontSize: 10, fontWeight: 700, color: lf ? ST.ok.c : C.ink3, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <i style={{ width: 6, height: 6, borderRadius: '50%', background: lf ? ST.ok.c : C.ink4, display: 'inline-block' }} />
        {lf ? 'live, every second' : i.cadence === 'daily' ? 'updated daily' : 'updated each minute'}
      </span>
    </div>
  )
}

type Gate = 'loading' | 'signin' | 'mfa' | 'denied' | 'ok'

export default function OpsPage() {
  const [gate, setGate] = useState<Gate>('loading')
  const [gateMsg, setGateMsg] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [report, setReport] = useState<Report | null>(null)
  const [reportErr, setReportErr] = useState('')
  const [loadingReport, setLoadingReport] = useState(false)
  const [secs, setSecs] = useState<Sec[]>([])
  const [now, setNow] = useState<Record<string, number | null> | null>(null)
  const [liveErr, setLiveErr] = useState('')
  const [hist, setHist] = useState<Record<string, (number | null)[]>>({})
  const [tab, setTab] = useState('overview')
  const [metric, setMetric] = useState('calls')
  const [filter, setFilter] = useState<'all' | Status>('all')
  const [platform, setPlatform] = useState<'' | 'web' | 'ios' | 'android'>('')
  const pq = (first: boolean) => (platform ? `${first ? '?' : '&'}platform=${platform}` : '')
  const tokenRef = useRef<string | null>(null)
  const [drill, setDrill] = useState<DrillSpec[]>([])
  const [incOpen, setIncOpen] = useState(0)
  const lastT = useRef(0)

  const token = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    tokenRef.current = data.session?.access_token ?? null
    return tokenRef.current
  }, [])

  const call = useCallback(async (path: string, init?: RequestInit) => {
    let t = tokenRef.current || (await token())
    if (!t) throw new Error('signin')
    const get = (tk: string) => fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${tk}`, ...(init?.body ? { 'Content-Type': 'application/json' } : {}) }, cache: 'no-store' })
    let res = await get(t)
    if (res.status === 401) {
      // Sign-in tokens last about an hour. Refresh once and retry before asking to sign in again.
      const { data } = await supabase.auth.refreshSession()
      t = data.session?.access_token ?? null
      tokenRef.current = t
      if (!t) throw new Error('signin')
      res = await get(t)
      if (res.status === 401) throw new Error('signin')
    }
    if (res.status === 204) return {}
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.detail || `Request failed (${res.status})`)
    return body
  }, [token])

  const checkAccess = useCallback(async () => {
    const t = await token()
    if (!t) { setGate('signin'); return }
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { setGate('mfa'); return }
    try { await call('/ops/me'); setGate('ok') } catch (e) {
      const m = e instanceof Error ? e.message : ''
      if (m === 'signin') setGate('signin')
      else { setGateMsg(m); setGate('denied') }
    }
  }, [call, token])

  useEffect(() => { checkAccess() }, [checkAccess])

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault(); setGateMsg('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) { setGateMsg(error.message); return }
    checkAccess()
  }
  const verify = async (e: React.FormEvent) => {
    e.preventDefault(); setGateMsg('')
    const { data } = await supabase.auth.mfa.listFactors()
    const f = data?.totp?.[0]
    if (!f) { setGateMsg('No authenticator app is set up on this account.'); return }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code })
    if (error) { setGateMsg(error.message); return }
    checkAccess()
  }

  const loadReport = useCallback(async () => {
    setLoadingReport(true)
    try { setReport(await call(`/ops/report${pq(true)}`)); setReportErr('') } catch (e) {
      const m = e instanceof Error ? e.message : ''
      if (m === 'signin') { setGateMsg('Your sign-in expired. Sign in again to keep watching.'); setGate('signin'); return }
      setReportErr(m || 'Could not load the report')
    }
    finally { setLoadingReport(false) }
  }, [call, platform]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (gate !== 'ok') return
    loadReport()
    const id = setInterval(loadReport, 60000)
    return () => clearInterval(id)
  }, [gate, loadReport])

  // New platform: start the live window over so series are not mixed.
  useEffect(() => { lastT.current = 0; setSecs([]); setHist({}); setNow(null) }, [platform])

  useEffect(() => {
    if (gate !== 'ok') return
    let stop = false
    const tick = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const d: Live = await call(`/ops/live${lastT.current ? `?since=${lastT.current - 2}${pq(false)}` : pq(true)}`)
        if (stop) return
        setLiveErr('')
        setSecs(prev => {
          const map: Record<number, Sec> = {}
          prev.forEach(s => { map[s.t] = s })
          d.seconds.forEach(s => { map[s.t] = s })
          const end = Math.floor(d.server_time) - 1 // the current second is still filling
          const out: Sec[] = []
          for (let t = end - WINDOW + 1; t <= end; t++) out.push(map[t] || { t })
          return out
        })
        lastT.current = Math.floor(d.server_time)
        setNow(d.now)
        if (typeof d.incidents_open === 'number') setIncOpen(d.incidents_open)
        setHist(h => {
          const next: Record<string, (number | null)[]> = {}
          Object.keys(d.now).forEach(k => { next[k] = [...(h[k] || []), d.now[k]].slice(-WINDOW) })
          return next
        })
      } catch (e) {
        const m = e instanceof Error ? e.message : ''
        if (m === 'signin') { setGateMsg('Your sign-in expired. Sign in again to keep watching.'); setGate('signin'); return }
        setLiveErr(m || 'Live data unavailable')
      }
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => { stop = true; clearInterval(id) }
  }, [gate, call, platform]) // eslint-disable-line react-hooks/exhaustive-deps

  const m = METRICS.find(x => x.id === metric) || METRICS[0]
  const mVals = secs.map(m.value)
  const mNums = mVals.filter((v): v is number => v !== null)
  const lastV = mNums.length ? mNums[mNums.length - 1] : null
  const openV = mNums.length ? mNums[0] : null
  const tabs = useMemo(() => [{ id: 'overview', title: 'Overview' }, ...(report?.tabs.map(t => ({ id: t.id, title: t.title })) || []), { id: 'incidents', title: 'Incidents' }, { id: 'flags', title: 'Flags & rollouts' }, { id: 'telemetry', title: 'Telemetry health' }, { id: 'checklist', title: 'Checklist (50)' }, { id: 'alerts', title: 'Alerts & history' }], [report])

  const shell: React.CSSProperties = { minHeight: '100vh', background: C.bg, color: C.ink, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif', fontSize: 14 }

  if (gate !== 'ok') {
    const input: React.CSSProperties = { width: '100%', padding: '9px 11px', borderRadius: 8, border: `1px solid ${C.line}`, fontSize: 14, boxSizing: 'border-box' }
    return (
      <div style={{ ...shell, display: 'grid', placeItems: 'center', padding: 16 }}>
        <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 16, padding: 24, width: '100%', maxWidth: 380 }}>
          <h1 style={{ fontSize: 20, fontWeight: 900, margin: '0 0 6px' }}>Production health</h1>
          {gate === 'loading' && <p style={{ color: C.ink2, fontSize: 13 }}>Checking access…</p>}
          {gate === 'signin' && (
            <form onSubmit={signIn} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ color: C.ink2, fontSize: 13, margin: '0 0 4px' }}>Sign in with your LiveKaart admin account. The shared admin password is not enough for this page.</p>
              <label htmlFor="ops-email" style={{ fontSize: 12, fontWeight: 600 }}>Email</label>
              <input id="ops-email" type="email" value={email} onChange={e => setEmail(e.target.value)} style={input} autoComplete="email" required />
              <label htmlFor="ops-pass" style={{ fontSize: 12, fontWeight: 600 }}>Password</label>
              <input id="ops-pass" type="password" value={password} onChange={e => setPassword(e.target.value)} style={input} autoComplete="current-password" required />
              <button type="submit" style={btn(true)}>Sign in</button>
            </form>
          )}
          {gate === 'mfa' && (
            <form onSubmit={verify} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ color: C.ink2, fontSize: 13, margin: 0 }}>Enter the 6-digit code from your authenticator app.</p>
              <input id="ops-code" inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} style={input} autoComplete="one-time-code" required />
              <button type="submit" style={btn(true)}>Verify</button>
            </form>
          )}
          {gate === 'denied' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ color: ST.bad.c, fontSize: 13, margin: 0 }}>{gateMsg || 'This account does not have the admin role.'}</p>
              <button type="button" style={btn(false)} onClick={async () => { await supabase.auth.signOut(); setGate('signin') }}>Use another account</button>
            </div>
          )}
          {gateMsg && gate !== 'denied' && <p style={{ color: ST.bad.c, fontSize: 12.5 }}>{gateMsg}</p>}
        </div>
      </div>
    )
  }

  const current = report?.tabs.find(t => t.id === tab)
  const num1 = (t: string) => { const m = String(t || '').replace(/,/g, '').match(/-?\d*\.?\d+/); return m ? parseFloat(m[0]) : null }
  const openItem = (label: string, value: string, status: string, note: string, target: string, live: string | null, cadence: string, source?: string) => {
    const m = (live && LIVE_TO_METRIC[live]) || metricFor(`${label} ${source || ''}`)
    const tgt = num1(target)
    const scaled = tgt !== null && /\bs\b/.test(target) && !/ms/.test(target) ? tgt * 1000 : tgt
    if (m && cadence !== 'daily' && !/daily|store|7 d|30 d|checks|probe|test/i.test(`${source || ''} ${cadence}`)) setDrill([{ view: 'metric', metric: m, title: label, target: scaled, status, note }])
    else setDrill([{ view: 'static', title: label, value, status, note, source, related: m }])
  }
  const counts = report?.counts
  const tabCount = (id: string) => {
    if (id === 'incidents' && incOpen) return <span style={{ fontSize: 10.5, fontWeight: 800, borderRadius: 99, padding: '0 6px', background: ST.bad.bg, color: ST.bad.c }}>{incOpen}</span>
    const t = report?.tabs.find(x => x.id === id)
    if (!t) return null
    const b = t.items.filter(i => i.status === 'bad').length, w = t.items.filter(i => i.status === 'warn').length
    if (b) return <span style={{ fontSize: 10.5, fontWeight: 800, borderRadius: 99, padding: '0 6px', background: ST.bad.bg, color: ST.bad.c }}>{b}</span>
    if (w) return <span style={{ fontSize: 10.5, fontWeight: 800, borderRadius: 99, padding: '0 6px', background: ST.warn.bg, color: ST.warn.c }}>{w}</span>
    return null
  }

  return (
    <div style={shell}>
      <style>{`@keyframes lkp{70%{box-shadow:0 0 0 8px rgba(26,127,55,0)}100%{box-shadow:0 0 0 0 rgba(26,127,55,0)}}
        .lk-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;margin-bottom:18px}
        .lk-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:16px;margin-bottom:16px}
        .lk-tabs::-webkit-scrollbar{height:4px} .lk-row{cursor:pointer} .lk-row:hover td{background:#f6f8fa} .lk-card{cursor:pointer;transition:box-shadow .15s} .lk-card:hover{box-shadow:0 0 0 3px #0969da22} .lk-card>*{flex:1} .lk-chart{cursor:pointer} .lk-live:hover b{color:#0969da!important;text-decoration:underline} button:focus-visible{outline:2px solid ${C.blue};outline-offset:2px}
        @media (prefers-reduced-motion:reduce){.lk-pulse{animation:none!important}}`}</style>
      <header style={{ position: 'sticky', top: 0, zIndex: 5, background: C.card, borderBottom: `1px solid ${C.line}`, padding: '10px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: C.ink2 }}>
          <span className="lk-pulse" style={{ width: 8, height: 8, borderRadius: '50%', background: liveErr ? ST.bad.c : ST.ok.c, boxShadow: '0 0 0 0 rgba(26,127,55,.4)', animation: liveErr ? 'none' : 'lkp 2s infinite' }} />
          {liveErr ? `Live feed stopped: ${liveErr}` : 'Live. Charts update every second; the full report every minute.'}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div role="group" aria-label="Platform" style={{ display: 'inline-flex', border: `1px solid ${C.line}`, borderRadius: 8, overflow: 'hidden' }}>
            {([['', 'All'], ['web', 'Web'], ['ios', 'iOS'], ['android', 'Android']] as const).map(([v, l]) => (
              <button key={l} type="button" onClick={() => setPlatform(v)} aria-pressed={platform === v}
                style={{ border: 0, borderRight: v === 'android' ? 0 : `1px solid ${C.line}`, padding: '6px 11px', fontSize: 12.5, cursor: 'pointer', background: platform === v ? C.ink : C.card, color: platform === v ? '#fff' : C.ink2, fontWeight: platform === v ? 700 : 400 }}>{l}</button>
            ))}
          </div>
          <button type="button" style={btn(false)} onClick={loadReport} disabled={loadingReport}>{loadingReport ? 'Running checks…' : 'Run checks now'}</button>
          <button type="button" style={btn(false)} onClick={async () => { await supabase.auth.signOut(); setGate('signin') }}>Sign out</button>
        </div>
      </header>

      <main style={{ maxWidth: 1280, margin: '0 auto', padding: '22px 20px 80px' }}>
        <h1 style={{ fontSize: 24, fontWeight: 900, margin: 0, letterSpacing: -0.5 }}>Production health</h1>
        <p style={{ color: C.ink2, fontSize: 12.5, margin: '4px 0 16px' }}>
          livekaart.com, api.livekaart.com, the iOS and Android apps, search, the assistant, voice and the agents.
          {report && <> Full report {new Date(report.generated_at).toLocaleTimeString()}, {(report.duration_ms / 1000).toFixed(1)} s.</>}
          {platform && <> Showing {platform === 'ios' ? 'iOS' : platform === 'android' ? 'Android' : 'web'} only. Model cost, database, store data and security checks are for the whole product.</>}
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: '10px 14px', marginBottom: 14, fontSize: 12.5, color: C.ink2 }}>
          {[['online', 'people using LiveKaart'], ['api_rps', 'API calls / s'], ['searches_min', 'searches / min'], ['ai_min', 'AI calls / min'], ['voice_min', 'voice / min'], ['fetch_success_pct', '% device calls OK']].map(([k, l], idx) => (
            <button key={k} type="button" className="lk-live" onClick={() => setDrill([{ view: 'metric', metric: LIVE_TO_METRIC[k], title: l.replace(/^./, c => c.toUpperCase()) }])} style={{ display: 'inline-flex', gap: 4, alignItems: 'baseline', padding: `0 0 0 ${idx ? 10 : 0}px`, borderWidth: `0 0 0 ${idx ? 1 : 0}px`, borderStyle: 'solid', borderColor: C.line2, background: 'none', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
              <b style={{ color: C.ink, fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>{fmt(now ? now[k] : null, k === 'api_rps' ? 1 : k === 'fetch_success_pct' ? 2 : 0)}</b>{l}
            </button>
          ))}
          {now && <span style={{ color: C.ink3 }}>iOS {now.online_ios} · Android {now.online_android} · web {now.online_web}</span>}
        </div>

        {counts && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 10, marginBottom: 14 }}>
            {(['bad', 'warn', 'ok', 'off'] as Status[]).map(s => (
              <button key={s} type="button" className="lk-card" onClick={() => { setFilter(s); setTab('checklist') }} style={{ background: ST[s].bg, border: `1px solid ${ST[s].c}33`, borderRadius: 12, padding: '10px 14px', display: 'flex', alignItems: 'baseline', gap: 10, cursor: 'pointer', font: 'inherit', textAlign: 'left' }}>
                <span style={{ fontSize: 24, fontWeight: 900, color: ST[s].c, fontVariantNumeric: 'tabular-nums' }}>{counts[s]}</span>
                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: C.ink2 }}>{ST[s].label}</span>
              </button>
            ))}
          </div>
        )}
        {incOpen > 0 && (
          <button type="button" onClick={() => setTab('incidents')} style={{ display: 'block', width: '100%', textAlign: 'left', background: ST.bad.bg, border: `1px solid ${ST.bad.c}55`, borderRadius: 10, padding: '10px 14px', color: ST.bad.c, fontSize: 13, fontWeight: 700, marginBottom: 14, cursor: 'pointer', font: 'inherit' }}>
            {incOpen} open incident{incOpen > 1 ? 's' : ''}. Open the Incidents tab for who is affected, traces and the release before it.
          </button>
        )}
        {reportErr && <div style={{ background: ST.bad.bg, border: `1px solid ${ST.bad.c}55`, borderRadius: 10, padding: '10px 14px', color: ST.bad.c, fontSize: 13, marginBottom: 14 }}>{reportErr}</div>}

        <nav className="lk-tabs" style={{ display: 'flex', gap: 4, overflowX: 'auto', borderBottom: `1px solid ${C.line}`, marginBottom: 18 }}>
          {tabs.map(t => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} style={{ border: 0, background: 'none', padding: '9px 12px', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap', color: tab === t.id ? C.ink : C.ink2, fontWeight: tab === t.id ? 700 : 400, borderBottom: `2px solid ${tab === t.id ? C.brand : 'transparent'}`, display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              {t.title}{tabCount(t.id)}
            </button>
          ))}
        </nav>

        {tab === 'overview' && (
          <>
            <section style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px', marginBottom: 16 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {METRICS.map(x => <button key={x.id} type="button" onClick={() => setMetric(x.id)} style={chip(metric === x.id)}>{x.name}</button>)}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 8 }}>
                <div>
                  <span style={{ fontSize: 30, fontWeight: 900, fontVariantNumeric: 'tabular-nums', letterSpacing: -0.6 }}>{fmt(lastV, m.dec)}{lastV !== null ? m.unit : ''}</span>
                  {lastV !== null && openV !== null && (
                    <span style={{ fontSize: 13, fontWeight: 700, marginLeft: 8, color: (m.good === 'up') === (lastV >= openV) ? ST.ok.c : ST.bad.c }}>
                      {lastV - openV >= 0 ? '+' : ''}{fmt(lastV - openV, m.dec)}
                    </span>
                  )}
                  <div style={{ fontSize: 11, color: ST.ok.c, fontWeight: 700, marginTop: 2 }}>live, last {Math.round(WINDOW / 60)} minutes, one point per second</div>
                </div>
                {mNums.length > 0 && (
                  <div style={{ display: 'flex', gap: 16, fontSize: 12, color: C.ink2, fontVariantNumeric: 'tabular-nums' }}>
                    <span>Open <b style={{ color: C.ink }}>{fmt(openV, m.dec)}</b></span>
                    <span>High <b style={{ color: C.ink }}>{fmt(Math.max(...mNums), m.dec)}</b></span>
                    <span>Low <b style={{ color: C.ink }}>{fmt(Math.min(...mNums), m.dec)}</b></span>
                  </div>
                )}
              </div>
              <div role="button" tabIndex={0} className="lk-chart" aria-label={`Open ${m.name} in full`} onClick={() => setDrill([{ view: 'metric', metric: CHART_TO_METRIC[m.id], title: m.name, target: m.target ?? null }])} onKeyDown={e => { if (e.key === 'Enter') setDrill([{ view: 'metric', metric: CHART_TO_METRIC[m.id], title: m.name, target: m.target ?? null }]) }}>
                <BigChart secs={secs} metric={m} />
              </div>
              <p style={{ fontSize: 11.5, color: C.ink3, margin: '6px 0 0' }}>Click the chart, any number or any row to open its full view: every platform, version and route, the calls behind it, and their traces.</p>
              {m.stack && (
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: C.ink2, marginTop: 8 }}>
                  {m.stack.map(k => <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: STACK_COLORS[k], display: 'inline-block' }} />{STACK_NAMES[k]}</span>)}
                </div>
              )}
            </section>

            <div className="lk-kpis">
              {METRICS.filter(x => x.id !== metric).map(x => {
                const v = secs.map(x.value)
                const nums = v.filter((n): n is number => n !== null)
                return (
                  <button key={x.id} type="button" onClick={() => setMetric(x.id)} style={{ textAlign: 'left', background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: '10px 12px', cursor: 'pointer' }}>
                    <div style={{ fontSize: 12, color: C.ink2, fontWeight: 600 }}>{x.name}</div>
                    <div style={{ fontSize: 18, fontWeight: 850, fontVariantNumeric: 'tabular-nums' }}>{fmt(nums.length ? nums[nums.length - 1] : null, x.dec)}{nums.length ? x.unit : ''}</div>
                    <Spark data={v} color={C.blue} />
                  </button>
                )
              })}
            </div>

            {report && (
              <>
                <div className="lk-kpis">
                  {report.overview.surfaces.map(s => (
                    <button key={s.name} type="button" onClick={() => setTab(s.tab)} style={{ textAlign: 'left', background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: '11px 13px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b style={{ fontSize: 14 }}>{s.name}</b><Pill s={s.status} /></div>
                      <span style={{ fontSize: 12, color: C.ink3 }}>{s.where}</span>
                      {s.facts.map(f => <span key={f} style={{ fontSize: 12.5, color: C.ink2 }}>{f}</span>)}
                    </button>
                  ))}
                </div>
                <div className="lk-cols">
                  <PanelView onRow={i => { const a = report.overview.attention[i]; openItem(a.label, showVal(a.value, a.unit), a.status, a.note, '', null, '') }} p={{ type: 'table', title: 'Needs attention', hint: 'Every Block and Warning, worst first. Click a row for its chart.', cols: ['Status', 'What', 'Value', 'Tab'], rows: report.overview.attention.map(a => [ST[a.status].label, a.label, showVal(a.value, a.unit), a.tab_title]) }} />
                  <section style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px' }}>
                    <h2 style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase', color: C.ink2, margin: '0 0 4px' }}>Shopper journey, 7 days</h2>
                    <p style={{ fontSize: 12, color: C.ink3, margin: '0 0 10px' }}>Sessions that reached each step, web and app.</p>
                    {report.overview.funnel.map(([l, v], i) => {
                      const top = report.overview.funnel[0][1] || 1
                      const prev = i ? report.overview.funnel[i - 1][1] : null
                      return (
                        <div key={l} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,190px) minmax(0,1fr) 100px', gap: 10, alignItems: 'center', fontSize: 12.5, marginBottom: 6 }}>
                          <span>{l}</span>
                          <div style={{ height: 18, background: C.line2, borderRadius: 5, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${((v || 0) / top) * 100}%`, background: C.brand }} /></div>
                          <span style={{ textAlign: 'right', color: C.ink2, fontVariantNumeric: 'tabular-nums' }}><b style={{ color: C.ink }}>{fmt(v)}</b>{prev ? ` ${Math.round(((v || 0) / prev) * 100)}%` : ''}</span>
                        </div>
                      )
                    })}
                  </section>
                </div>
                <PanelView p={{ type: 'table', title: 'Three backends, used by every app', hint: 'iOS and Android are one Expo app and call the same APIs as the website. Calls per second are live.', cols: ['Backend', 'Built with', 'Handles', 'App uses', 'Website uses', 'Routes', 'Calls / s now'],
                  rows: report.overview.backends.map(b => [b.name, b.built, b.handles, b.app, b.web, b.routes, fmt(now ? now[b.live] : null, 2)]) }} />
              </>
            )}
          </>
        )}

        {current && (
          <>
            <div className="lk-kpis">{current.items.map(i => (
              <div key={i.label} role="button" tabIndex={0} className="lk-card" style={{ display: 'flex', borderRadius: 12 }} onClick={() => openItem(i.label, showVal(i.value, i.unit), i.status, i.note, i.target, i.live, i.cadence)} onKeyDown={e => { if (e.key === 'Enter') openItem(i.label, showVal(i.value, i.unit), i.status, i.note, i.target, i.live, i.cadence) }}>
                <Card i={i} now={now} hist={hist} />
              </div>
            ))}</div>
            <div className="lk-cols">{current.panels.map((p, idx) => <PanelView key={idx} p={p} />)}</div>
          </>
        )}

        {tab === 'incidents' && <IncidentsView call={call} open={s => setDrill([s])} />}
        {tab === 'flags' && <FlagsView call={call} open={s => setDrill([s])} />}
        {tab === 'telemetry' && <TelemetryView call={call} />}

        {tab === 'checklist' && report && (
          <>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              {(['all', 'bad', 'warn', 'ok', 'off'] as const).map(f => (
                <button key={f} type="button" onClick={() => setFilter(f)} style={chip(filter === f)}>
                  {f === 'all' ? 'All 50' : `${ST[f].label} (${report.checklist.filter(c => c.status === f).length})`}
                </button>
              ))}
            </div>
            <PanelView onRow={i => { const c = report.checklist.filter(x => filter === 'all' || x.status === filter)[i]; openItem(c.area, c.value ?? '–', c.status, `${c.measure}. ${c.note || ''}`.trim(), c.measure, null, '', c.source) }} p={{ type: 'table', title: 'Production checklist', hint: 'The same 50 areas as the creaivelabs dashboard. Click a row for its chart.', cols: ['#', 'Area', 'Measure', 'Status', 'Value', 'Source'],
              rows: report.checklist.filter(c => filter === 'all' || c.status === filter).map(c => [c.n, c.area, c.measure, ST[c.status].label, c.value, c.source]) }} />
          </>
        )}

        {tab === 'alerts' && report && (
          <div className="lk-cols">
            <PanelView p={{ type: 'table', title: 'Alert rules', hint: report.last_alert ? `Last alert: ${report.last_alert.subject}, ${new Date(report.last_alert.at * 1000).toLocaleString()}` : 'No alert sent yet.', cols: ['When', 'Then'], rows: report.alerts.map(a => [a.when, a.then]) }} />
            <PanelView p={{ type: 'table', title: 'Daily snapshots', hint: 'Saved by the 12:30 UTC job.', cols: ['When', 'Block', 'Warning', 'Availability', 'API p95'],
              rows: report.history.map(h => [new Date(h.created_at).toLocaleDateString(), h.summary.counts?.bad ?? '–', h.summary.counts?.warn ?? '–', h.summary.availability ?? '–', h.summary.api_p95 ?? '–']) }} />
            <PanelView p={{ type: 'table', title: 'Recorder health', hint: 'Whether monitoring itself is working.', cols: ['Check', 'Value'],
              rows: [['Events stored', report.recorder.events_stored], ['Oldest event kept', report.recorder.oldest_event], ['Events lost in this server instance', report.recorder.dropped_in_this_instance], ['Last write error', report.recorder.last_error || 'none'], ...Object.entries(report.errors).map(([k, v]) => [`Query failed: ${k}`, v])] }} />
          </div>
        )}

        {!report && !reportErr && !['incidents', 'flags', 'telemetry'].includes(tab) && <p style={{ color: C.ink2, fontSize: 13 }}>Running every check. This takes about 10 to 30 seconds.</p>}
      </main>
      <Drill stack={drill} setStack={setDrill} call={call} platform={platform} />
    </div>
  )
}

function btn(primary: boolean): React.CSSProperties {
  return { padding: '7px 13px', borderRadius: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', border: `1px solid ${primary ? C.ink : C.line}`, background: primary ? C.ink : C.card, color: primary ? '#fff' : C.ink }
}
function chip(on: boolean): React.CSSProperties {
  return { padding: '5px 11px', borderRadius: 99, fontSize: 12, fontWeight: 700, cursor: 'pointer', background: on ? C.ink : C.card, color: on ? '#fff' : C.ink2, border: `1px solid ${on ? C.ink : C.line}` }
}
