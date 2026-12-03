'use client'

// Drill-down panel for the production health page. Opens from any number, card,
// checklist row or table row. Three views:
//   metric   one measure over time (per second when live), sliced by platform,
//            app version, route, model or status; click a slice to narrow further
//   trace    one request as a waterfall: phone -> API -> model / database
//   session  one app launch or browser tab, every event in order
// Data: GET /ops/explore, /ops/trace/{id}, /ops/session/{id} (admin only).

import { useCallback, useEffect, useRef, useState } from 'react'

const C = {
  bg: '#f6f8fa', card: '#ffffff', ink: '#1f2328', ink2: '#57606a', ink3: '#6e7781', ink4: '#8c959f', line: '#d0d7de', line2: '#eaeef2',
  blue: '#0969da', blueBg: '#ddf4ff', violet: '#8250df', teal: '#1b7c83', ok: '#1a7f37', okBg: '#dafbe1', warn: '#9a6700', warnBg: '#fff8c5', bad: '#cf222e', badBg: '#ffebe9',
}
const KIND_COLOR: Record<string, string> = { fetch: C.ink, req: C.blue, ai: C.violet, search: C.teal, voice: '#bf8700', error: C.bad, crash: C.bad, page: C.ink3, screen: C.ink3, vital: C.teal, action: C.ink2, start: C.ink2, beat: C.ink4, probe: C.ink4 }
const KIND_NAME: Record<string, string> = { fetch: 'Device call', req: 'API request', ai: 'Model call', search: 'Search', voice: 'Voice', error: 'Error', crash: 'Crash', page: 'Page view', screen: 'Screen', vital: 'Web vital', action: 'Action', start: 'App start', beat: 'Heartbeat', probe: 'Probe' }

export type DrillSpec =
  | { view: 'metric'; metric: string; title?: string; target?: number | null; status?: string; note?: string; filters?: Record<string, string> }
  | { view: 'trace'; id: string }
  | { view: 'session'; id: string }
  | { view: 'static'; title: string; value: string; status: string; note: string; source?: string; related?: string | null }

type Row = { t: number; v?: number | null; p50?: number | null; p95?: number | null; p99?: number | null; n?: number }
type Ev = { ts: number; source: string; kind: string; name: string | null; path: string | null; status: number | null; dur: number | null; value: number | null; session: string | null; trace: string | null; meta: Record<string, unknown> }
type Explore = {
  metric: string; label: string; type: 'rate' | 'latency' | 'pct' | 'money' | 'people' | 'conv'; unit: string; range: string; step: number; window: number
  server_time: number; by: string; by_label: string; filters: Record<string, string>; series: Row[]; total: Row
  breakdown: ({ key: string } & Row)[]; events: Ev[]; dims: Record<string, string>
  releases?: { ts: number; source: string; name: string; what: string }[]
  compare?: { release: { ts: number; name: string; what: string }; span: number; before: Row; after: Row } | null
}

// Which live number, card or checklist row opens which metric.
const KEYWORDS: [RegExp, string][] = [
  [/invent/i, 'ai_invented'], [/first (streamed )?word|ttft|first token/i, 'first_token'], [/speech to audio|voice.*(p50|p95|latency|ms)/i, 'voice_latency'],
  [/zero.?result|no results/i, 'zero_results'], [/ai .*(p95|latency)|model latency|assistant p95/i, 'ai_latency'], [/ai .*(fail|error)|model.*fail/i, 'ai_failures'],
  [/spend|cost|\$/i, 'ai_cost'], [/ai (calls|answers)|model calls/i, 'ai_calls'], [/5xx|error rate|api reliability|server errors/i, 'api_errors'],
  [/p95|p50|p99|latency|response time/i, 'api_latency'], [/device calls|failed calls|fetch/i, 'device_fail'], [/js error|browser .*error|crash|errors \//i, 'errors'],
  [/store click|directions|conversion|went on to a store/i, 'store_actions'], [/search/i, 'searches'], [/view/i, 'views'], [/online|people using|active users|users now/i, 'online'], [/api calls|throughput|requests|calls \/ s/i, 'api_calls'],
]
export function metricFor(text: string): string | null {
  for (const [re, m] of KEYWORDS) if (re.test(text)) return m
  return null
}
export const LIVE_TO_METRIC: Record<string, string> = {
  online: 'online', api_rps: 'api_calls', searches_min: 'searches', ai_min: 'ai_calls', voice_min: 'voice_latency', fetch_success_pct: 'device_fail',
  api_p95: 'api_latency', api_p50: 'api_latency', api_err_pct: 'api_errors', zero_result_pct: 'zero_results', ai_p95: 'ai_latency', ai_cost_min: 'ai_cost',
  ai_invented: 'ai_invented', ttft_p95: 'first_token', voice_p50: 'voice_latency', js_errors_min: 'errors', views_min: 'views', ai_failed: 'ai_failures',
  rps_next: 'device_fail', rps_supabase: 'device_fail', rps_fastapi_clients: 'device_fail',
}
export const CHART_TO_METRIC: Record<string, string> = {
  calls: 'api_calls', api: 'api_calls', api_p95: 'api_latency', api_err: 'api_errors', fail: 'device_fail', searches: 'searches', ai: 'ai_calls', views: 'views', errors: 'errors', voice: 'voice_latency',
}

const RANGES: [string, string][] = [['5m', 'Live 5 min'], ['1h', '1 h'], ['24h', '24 h'], ['7d', '7 d'], ['30d', '30 d']]
const NEXT_DIM: Record<string, string> = { platform: 'version', version: 'device', device: 'route', route: 'status', model: 'feature', feature: 'route', status: 'route', backend: 'route', os: 'version', browser: 'route' }

const num = (v: number | null | undefined, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '–' : v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }))
function show(v: number | null | undefined, x: Pick<Explore, 'type' | 'unit'>) {
  if (v === null || v === undefined) return '–'
  if (x.type === 'money') return '$' + num(v, v < 0.1 ? 4 : 2)
  if (x.type === 'latency') return v >= 1000 ? num(v / 1000, 2) + ' s' : num(v, 0) + ' ms'
  if (x.type === 'pct' || x.type === 'conv') return num(v, v < 10 ? 2 : 1) + '%'
  if (x.type === 'rate') return num(v, v < 10 ? 2 : 0) + ' /min'
  return num(v, 0)
}
const main = (r: Row, t: Explore['type']) => (t === 'latency' ? r.p95 : r.v) ?? null
const ago = (sec: number) => (sec < 1 ? 'now' : sec < 60 ? `${Math.round(sec)} s ago` : sec < 3600 ? `${Math.round(sec / 60)} min ago` : sec < 86400 ? `${Math.round(sec / 3600)} h ago` : `${Math.round(sec / 86400)} d ago`)
const clock = (ts: number) => new Date(ts * 1000).toLocaleTimeString([], { hour12: false })
const plat = (e: Ev) => (e.source === 'api' ? String(e.meta?.plat || 'server') : e.source)
// Model calls carry token counts in meta.in / meta.out and their cost in value (USD).
const nOrNull = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null)
const tokens = (e: Ev) => {
  if (e.kind !== 'ai') return ''
  const a = nOrNull(e.meta?.in), b = nOrNull(e.meta?.out)
  return a == null && b == null ? '–' : `${num(a, 0)} / ${num(b, 0)}`
}
const cost = (e: Ev) => (e.kind === 'ai' ? (e.value != null ? `$${num(e.value, 4)}` : '–') : '')

function Chart({ d, target }: { d: Explore; target?: number | null }) {
  const [hover, setHover] = useState<number | null>(null)
  const ref = useRef<SVGSVGElement>(null)
  const W = 960, H = 260, L = 8, R = 78, T = 12, B = 26
  // Fill every bucket in the window so gaps show as zero traffic, like a stock chart.
  const end = Math.floor(d.server_time / d.step) * d.step - (d.step === 1 ? 1 : 0)
  const n = Math.max(2, Math.round(d.window / d.step))
  const map = new Map(d.series.map(r => [r.t, r]))
  const rows: Row[] = Array.from({ length: n }, (_, i) => { const t = end - (n - 1 - i) * d.step; return map.get(t) || { t } })
  const zeroFill = d.type === 'rate' || d.type === 'money' || d.type === 'people'
  const lines: { name: string; color: string; vals: (number | null)[] }[] = d.type === 'latency'
    ? [{ name: 'p50', color: C.teal, vals: rows.map(r => r.p50 ?? null) }, { name: 'p95', color: C.blue, vals: rows.map(r => r.p95 ?? null) }, { name: 'p99', color: C.violet, vals: rows.map(r => r.p99 ?? null) }]
    : [{ name: d.label, color: C.blue, vals: rows.map(r => r.v ?? (zeroFill ? 0 : null)) }]
  const all = lines.flatMap(l => l.vals).filter((v): v is number => v !== null)
  if (target != null) all.push(target)
  const mx = Math.max(1e-9, ...all) * 1.15, mn = 0
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1)
  const y = (v: number) => T + ((mx - v) * (H - T - B)) / (mx - mn)
  const path = (vals: (number | null)[]) => { let s = '', pen = false; vals.forEach((v, i) => { if (v === null) { pen = false; return } s += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `; pen = true }); return s }
  const mainVals = lines[d.type === 'latency' ? 1 : 0].vals
  const lastI = mainVals.reduce((a: number, v, i) => (v !== null ? i : a), -1)
  const onMove = (e: React.MouseEvent) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return
    const px = ((e.clientX - r.left) / r.width) * W
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1)))))
  }
  if (!all.length) return <div style={{ height: 180, display: 'grid', placeItems: 'center', color: C.ink3, fontSize: 13, border: `1px dashed ${C.line}`, borderRadius: 10 }}>No events in this window yet. The chart fills as soon as people use this part of LiveKaart.</div>
  return (
    <div style={{ position: 'relative' }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label={`${d.label} over ${d.range}`}>
        {[0, 1, 2, 3, 4].map(k => { const v = mn + ((mx - mn) * k) / 4; return <g key={k}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={C.line2} /><text x={W - R + 8} y={y(v) + 4} fontSize={11} fill={C.ink3}>{show(v, d)}</text></g> })}
        {target != null && <g><line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke={C.warn} strokeDasharray="5 4" /><text x={L + 6} y={y(target) - 6} fontSize={11} fill={C.warn} fontWeight={700}>target {show(target, d)}</text></g>}
        {d.type !== 'latency' && <path d={`${path(mainVals)} L${x(lastI < 0 ? 0 : lastI)},${y(0)} L${x(mainVals.findIndex(v => v !== null))},${y(0)} Z`} fill={C.blue} fillOpacity={0.08} />}
        {lines.map((l, j) => <path key={l.name} d={path(l.vals)} fill="none" stroke={l.color} strokeWidth={j === (d.type === 'latency' ? 1 : 0) ? 2.2 : 1.4} strokeLinejoin="round" />)}
        {lastI >= 0 && mainVals[lastI] !== null && (
          <g>
            <circle cx={x(lastI)} cy={y(mainVals[lastI] as number)} r={4} fill={C.blue} />
            <rect x={W - R + 2} y={y(mainVals[lastI] as number) - 9} width={R - 4} height={18} rx={4} fill={C.blue} />
            <text x={W - R + 6} y={y(mainVals[lastI] as number) + 4} fontSize={11} fill="#fff" fontWeight={700}>{show(mainVals[lastI], d)}</text>
          </g>
        )}
        {[0, 0.5, 1].map(r => { const i = Math.round(r * (n - 1)); return <text key={r} x={x(i)} y={H - 7} fontSize={11} fill={C.ink3} textAnchor={r === 0 ? 'start' : r === 1 ? 'end' : 'middle'}>{ago((n - 1 - i) * d.step)}</text> })}
        {(d.releases || []).filter(r => r.ts >= rows[0].t && r.ts <= rows[n - 1].t + d.step).map((r, k) => { const xi = x(((r.ts - rows[0].t) / d.step)); return (
          <g key={k}><line x1={xi} x2={xi} y1={T} y2={H - B} stroke={C.warn} strokeWidth={1.5} strokeDasharray="3 3" /><rect x={xi - 4} y={T - 2} width={8} height={8} transform={`rotate(45 ${xi} ${T + 2})`} fill={C.warn} /><title>{r.name} at {clock(r.ts)}</title></g>) })}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={C.ink} strokeOpacity={0.3} />}
      </svg>
      {hover !== null && (
        <div style={{ position: 'absolute', top: 6, left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > n * 0.7 ? '-105%' : '5%'})`, background: C.ink, color: '#fff', fontSize: 11.5, padding: '6px 8px', borderRadius: 8, pointerEvents: 'none', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          <b>{clock(rows[hover].t)}</b>{rows[hover].n ? ` · ${rows[hover].n} events` : ''}
          {lines.map(l => <div key={l.name}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: l.color, marginRight: 5 }} />{l.name}: {show(l.vals[hover], d)}</div>)}
        </div>
      )}
      {lines.length > 1 && <div style={{ display: 'flex', gap: 12, fontSize: 11.5, color: C.ink2, marginTop: 6 }}>{lines.map(l => <span key={l.name}><i style={{ display: 'inline-block', width: 10, height: 3, borderRadius: 2, background: l.color, marginRight: 5, verticalAlign: 'middle' }} />{l.name}</span>)}</div>}
    </div>
  )
}

const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '12px 14px', minWidth: 0 }
const h3: React.CSSProperties = { margin: '0 0 2px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5, color: C.ink2, fontWeight: 800 }
const hint: React.CSSProperties = { margin: '0 0 8px', fontSize: 12, color: C.ink3 }
const seg = (on: boolean): React.CSSProperties => ({ border: 0, borderRight: `1px solid ${C.line}`, padding: '6px 10px', fontSize: 12.5, cursor: 'pointer', background: on ? C.ink : C.card, color: on ? '#fff' : C.ink2, fontWeight: on ? 700 : 400 })
const linkBtn: React.CSSProperties = { border: 0, background: 'none', padding: 0, color: C.blue, cursor: 'pointer', font: 'inherit', textDecoration: 'underline', textUnderlineOffset: 2 }

function MetricView({ spec, call, platform, open }: { spec: Extract<DrillSpec, { view: 'metric' }>; call: (p: string) => Promise<any>; platform: string; open: (s: DrillSpec) => void }) {
  const [range, setRange] = useState('5m')
  const [by, setBy] = useState(spec.metric.startsWith('ai') ? 'model' : 'platform')
  const [filters, setFilters] = useState<Record<string, string>>(spec.filters || {})
  const [d, setD] = useState<Explore | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const q = new URLSearchParams({ metric: spec.metric, range, by })
    if (platform) q.set('platform', platform)
    if (Object.keys(filters).length) q.set('filters', JSON.stringify(filters))
    try { setD(await call(`/ops/explore?${q}`)); setErr('') } catch (e) { setErr(e instanceof Error ? e.message : 'Could not load') }
  }, [call, spec.metric, range, by, filters, platform])
  useEffect(() => {
    load()
    const id = setInterval(() => { if (document.visibilityState === 'visible') load() }, range === '5m' ? 1000 : range === '1h' ? 10000 : 60000)
    return () => clearInterval(id)
  }, [load, range])

  if (!d) return <p style={{ color: err ? C.bad : C.ink2, fontSize: 13 }}>{err || 'Loading…'}</p>
  const vals = d.series.map(r => main(r, d.type)).filter((v): v is number => v !== null)
  const first = vals[0] ?? null, last = vals[vals.length - 1] ?? null
  const good = d.type === 'rate' || d.type === 'people' || d.type === 'conv'
  const change = first !== null && last !== null ? last - first : null
  const events = d.total.n ?? 0
  const bmax = Math.max(1e-9, ...d.breakdown.map(b => main(b, d.type) ?? 0))
  const slice = (key: string) => { setFilters(f => ({ ...f, [d.by]: key })); setBy(NEXT_DIM[d.by] || 'route') }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div role="group" aria-label="Time range" style={{ display: 'inline-flex', border: `1px solid ${C.line}`, borderRadius: 8, overflow: 'hidden' }}>
          {RANGES.map(([k, l]) => <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)} style={seg(range === k)}>{l}</button>)}
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, color: range === '5m' ? C.ok : C.ink3 }}>{range === '5m' ? 'live, one point per second' : `one point per ${d.step >= 86400 ? 'day' : d.step >= 3600 ? 'hour' : d.step >= 60 ? d.step / 60 + ' min' : d.step + ' s'}`}</span>
        {platform && <span style={{ fontSize: 12, color: C.ink2 }}>Platform switch at the top: {platform}</span>}
      </div>
      {Object.keys(filters).length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
          <span style={{ color: C.ink3 }}>Narrowed to</span>
          {Object.entries(filters).map(([k, v]) => (
            <button key={k} type="button" onClick={() => setFilters(f => { const n = { ...f }; delete n[k]; return n })} style={{ border: `1px solid ${C.blue}`, background: C.blueBg, color: C.blue, borderRadius: 99, padding: '3px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }} aria-label={`Remove ${k === 'flag' ? 'flag' : d.dims[k]} ${v}`}>
              {k === 'flag' ? `Flag ${v.replace('=', ' ')}` : `${d.dims[k]}: ${v}`} ×
            </button>
          ))}
          <button type="button" style={linkBtn} onClick={() => setFilters({})}>Clear</button>
        </div>
      )}
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div>
          <span style={{ fontSize: 38, fontWeight: 850, letterSpacing: -1, fontVariantNumeric: 'tabular-nums' }}>{show(d.type === 'latency' ? d.total.p95 : d.total.v, d)}</span>
          {change !== null && Math.abs(change) > 1e-9 && <span style={{ fontSize: 14, fontWeight: 700, marginLeft: 10, color: (change >= 0) === good ? C.ok : C.bad }}>{change >= 0 ? '+' : ''}{show(change, d)}</span>}
          <div style={{ fontSize: 12.5, color: C.ink2, marginTop: 6 }}>{d.type === 'latency' ? 'p95 over' : d.type === 'rate' ? 'Average over' : d.type === 'money' ? 'Total over' : 'Over'} the {RANGES.find(r => r[0] === range)?.[1].toLowerCase()} window{spec.target != null ? `. Target ${show(spec.target, d)}.` : '.'}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(92px,1fr))', gap: 8, flex: 1, maxWidth: 520 }}>
          {([['Events', num(events)], ...(d.type === 'latency' ? [['p50', show(d.total.p50, d)], ['p95', show(d.total.p95, d)], ['p99', show(d.total.p99, d)]] : [['High', show(vals.length ? Math.max(...vals) : null, d)], ['Low', show(vals.length ? Math.min(...vals) : null, d)]])] as [string, string][]).map(([k, v]) => (
            <div key={k} style={{ background: C.card, border: `1px solid ${C.line2}`, borderRadius: 10, padding: '7px 10px' }}><span style={{ display: 'block', fontSize: 10.5, color: C.ink3, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>{k}</span><b style={{ fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>{v}</b></div>
          ))}
        </div>
      </div>
      <section style={card}>
        <h3 style={h3}>{d.type === 'latency' ? 'p50, p95 and p99' : d.label}</h3>
        <p style={hint}>Hover for exact values.{err ? ` Refresh failed: ${err}` : ''}</p>
        <Chart d={d} target={spec.target} />
      </section>
      {d.compare && (() => {
        const b = main(d.compare.before, d.type), a = main(d.compare.after, d.type)
        const worseUp = d.type === 'latency' || d.type === 'pct' || d.metric === 'errors' || d.metric === 'ai_cost'
        const pct = b && a !== null ? ((a - b) / b) * 100 : null
        const regress = pct !== null && (worseUp ? pct > 20 : pct < -20) && (d.compare.after.n ?? 0) >= 10
        return (
          <section style={{ ...card, borderColor: regress ? C.bad : C.line }}>
            <h3 style={h3}>Latest release: {d.compare.release.name}</h3>
            <p style={hint}>Shipped {new Date(d.compare.release.ts * 1000).toLocaleString()}. The {Math.round(d.compare.span / 60)} minutes before it against the {Math.round(d.compare.span / 60)} minutes after. Orange lines on the chart mark releases and flag changes.</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 8 }}>
              {([['Before', show(b, d), `${num(d.compare.before.n)} events`], ['After', show(a, d), `${num(d.compare.after.n)} events`], ['Change', pct === null ? '–' : `${pct >= 0 ? '+' : ''}${num(pct, 1)}%`, regress ? 'Regression: more than 20% worse' : 'Within 20%']] as [string, string, string][]).map(([k, v, h]) => (
                <div key={k} style={{ background: k === 'Change' && regress ? C.badBg : C.bg, borderRadius: 10, padding: '8px 10px' }}><span style={{ display: 'block', fontSize: 10.5, color: C.ink3, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>{k}</span><b style={{ fontSize: 18, color: k === 'Change' && regress ? C.bad : C.ink }}>{v}</b><span style={{ display: 'block', fontSize: 11.5, color: C.ink3 }}>{h}</span></div>
              ))}
            </div>
          </section>
        )
      })()}
      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <div><h3 style={h3}>Slice by {d.by_label.toLowerCase()}</h3><p style={{ ...hint, margin: 0 }}>Click a bar to narrow everything on this panel to it.</p></div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {Object.entries(d.dims).map(([k, l]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)} style={{ padding: '4px 10px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, cursor: 'pointer', background: by === k ? C.ink : C.card, color: by === k ? '#fff' : C.ink2, border: `1px solid ${by === k ? C.ink : C.line}` }}>{l}</button>)}
          </div>
        </div>
        {d.breakdown.length === 0 ? <p style={{ color: C.ink3, fontSize: 13, margin: 0 }}>Nothing to slice in this window.</p> : d.breakdown.map(b => (
          <button key={b.key} type="button" onClick={() => slice(b.key)} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px', gap: 10, alignItems: 'center', width: '100%', border: 0, background: 'none', padding: '3px 0', cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ position: 'relative', height: 24, background: C.line2, borderRadius: 6, overflow: 'hidden', display: 'block' }}>
              <i style={{ position: 'absolute', inset: 0, width: `${((main(b, d.type) ?? 0) / bmax) * 100}%`, background: C.blue, opacity: 0.22 }} />
              <span style={{ position: 'relative', padding: '0 8px', lineHeight: '24px', fontSize: 12.5, color: C.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>{b.key}</span>
            </span>
            <span style={{ textAlign: 'right', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}><b>{show(main(b, d.type), d)}</b> <span style={{ color: C.ink3 }}>{num(b.n)}</span></span>
          </button>
        ))}
      </section>
      <section style={card}>
        <h3 style={h3}>Newest events</h3>
        <p style={hint}>The calls behind this number, newest first. Open a trace to see where the time went, or a session to replay it.</p>
        <Events evs={d.events} open={open} />
      </section>
    </div>
  )
}

function Events({ evs, open }: { evs: Ev[]; open: (s: DrillSpec) => void }) {
  if (!evs.length) return <p style={{ color: C.ink3, fontSize: 13, margin: 0 }}>No events in this window.</p>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
        <thead><tr>{['Time', 'Platform', 'What', 'Status', 'Took', 'Tokens in / out', 'Cost', 'Trace', 'Session'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.4, color: C.ink3, padding: '4px 8px', borderBottom: `1px solid ${C.line}` }}>{h}</th>)}</tr></thead>
        <tbody>
          {evs.map((e, i) => {
            const bad = (e.status ?? 200) >= 500 || e.status === 0 || e.kind === 'error' || e.kind === 'crash'
            return (
              <tr key={`${e.ts}-${i}`} style={{ borderBottom: `1px solid ${C.line2}` }}>
                <td style={{ padding: '5px 8px', whiteSpace: 'nowrap' }}>{clock(e.ts)}</td>
                <td style={{ padding: '5px 8px' }}>{plat(e)}{e.meta?.ver ? ` ${e.meta.ver}` : ''}</td>
                <td style={{ padding: '5px 8px', maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span style={{ color: KIND_COLOR[e.kind] || C.ink2, fontWeight: 700 }}>{KIND_NAME[e.kind] || e.kind}</span> {[e.name, e.path].filter(Boolean).join(' ')}</td>
                <td style={{ padding: '5px 8px', color: bad ? C.bad : C.ok, fontWeight: 700 }}>{e.status ?? ''}</td>
                <td style={{ padding: '5px 8px', whiteSpace: 'nowrap' }}>{e.dur != null ? `${num(e.dur, 0)} ms` : ''}</td>
                <td style={{ padding: '5px 8px', whiteSpace: 'nowrap' }}>{tokens(e)}</td>
                <td style={{ padding: '5px 8px', whiteSpace: 'nowrap', fontWeight: e.kind === 'ai' ? 700 : 400 }}>{cost(e)}</td>
                <td style={{ padding: '5px 8px' }}>{e.trace ? <button type="button" style={linkBtn} onClick={() => open({ view: 'trace', id: e.trace as string })}>open</button> : ''}</td>
                <td style={{ padding: '5px 8px' }}>{e.session ? <button type="button" style={linkBtn} onClick={() => open({ view: 'session', id: e.session as string })}>replay</button> : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function TraceView({ id, call, open }: { id: string; call: (p: string) => Promise<any>; open: (s: DrillSpec) => void }) {
  const [d, setD] = useState<{ total_ms: number; start: number; spans: (Ev & { start: number; end: number })[]; session: string | null } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { call(`/ops/trace/${encodeURIComponent(id)}`).then(setD).catch(e => setErr(e instanceof Error ? e.message : 'Could not load')) }, [call, id])
  if (!d) return <p style={{ color: err ? C.bad : C.ink2, fontSize: 13 }}>{err || 'Loading…'}</p>
  if (!d.spans.length) return <p style={{ color: C.ink3, fontSize: 13 }}>No events were recorded for this trace. Events are kept for 30 days.</p>
  const total = Math.max(1, d.total_ms)
  const ai = d.spans.filter(s => s.kind === 'ai')
  const aiCost = ai.reduce((t, s) => t + (s.value ?? 0), 0)
  const aiIn = ai.reduce((t, s) => t + (nOrNull(s.meta?.in) ?? 0), 0), aiOut = ai.reduce((t, s) => t + (nOrNull(s.meta?.out) ?? 0), 0)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div><span style={{ fontSize: 38, fontWeight: 850, letterSpacing: -1 }}>{num(total, 0)} ms</span><div style={{ fontSize: 12.5, color: C.ink2, marginTop: 6 }}>End to end, {new Date(d.start * 1000).toLocaleString()}. {d.spans.length} steps.{ai.length ? <> AI: <b>${num(aiCost, 4)}</b> for {num(aiIn, 0)} tokens in and {num(aiOut, 0)} out ({ai.length} model {ai.length === 1 ? 'call' : 'calls'}).</> : null}</div></div>
        {d.session && <button type="button" style={linkBtn} onClick={() => open({ view: 'session', id: d.session as string })}>Replay the whole session</button>}
      </div>
      <section style={card}>
        <h3 style={h3}>Waterfall</h3>
        <p style={hint}>Each bar is one step, placed where it started and sized by how long it took. The longest bar is where the time went.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {d.spans.map((s, i) => {
            const left = ((s.start - d.start) * 1000) / total * 100, width = Math.max(0.8, ((s.end - s.start) * 1000) / total * 100)
            const bad = (s.status ?? 200) >= 500 || s.status === 0
            return (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,380px) minmax(0,1fr) 80px', gap: 10, alignItems: 'center', fontSize: 12.5 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><b style={{ color: KIND_COLOR[s.kind] || C.ink2 }}>{KIND_NAME[s.kind] || s.kind}</b> {[s.name, s.path].filter(Boolean).join(' ')}{s.kind === 'ai' ? ` · ${cost(s)}` : ''}</span>
                <span style={{ position: 'relative', height: 18, background: C.line2, borderRadius: 5 }}><i style={{ position: 'absolute', left: `${Math.min(99, left)}%`, width: `${Math.min(100 - Math.min(99, left), width)}%`, top: 0, bottom: 0, borderRadius: 5, background: bad ? C.bad : KIND_COLOR[s.kind] || C.blue, opacity: 0.85 }} /></span>
                <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: bad ? C.bad : C.ink }}>{s.dur != null ? `${num(s.dur, 0)} ms` : '·'}</span>
              </div>
            )
          })}
        </div>
      </section>
      <section style={card}><h3 style={h3}>Details</h3><Events evs={d.spans} open={open} /></section>
    </div>
  )
}

function SessionView({ id, call, open }: { id: string; call: (p: string) => Promise<any>; open: (s: DrillSpec) => void }) {
  const [d, setD] = useState<{ platform: string | null; version: string | null; errors: number; events: Ev[] } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { call(`/ops/session/${encodeURIComponent(id)}`).then(setD).catch(e => setErr(e instanceof Error ? e.message : 'Could not load')) }, [call, id])
  if (!d) return <p style={{ color: err ? C.bad : C.ink2, fontSize: 13 }}>{err || 'Loading…'}</p>
  if (!d.events.length) return <p style={{ color: C.ink3, fontSize: 13 }}>No events for this session.</p>
  const t0 = d.events[0].ts
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ fontSize: 13, color: C.ink2 }}>{d.platform || 'unknown platform'}{d.version ? `, app ${d.version}` : ''}. {d.events.length} events over {num((d.events[d.events.length - 1].ts - t0) / 60, 1)} min. <b style={{ color: d.errors ? C.bad : C.ok }}>{d.errors ? `${d.errors} failed` : 'No failures'}</b>. The session id is random per app launch or browser tab and is not linked to a person.</div>
      <section style={card}>
        <h3 style={h3}>Journey, step by step</h3>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
          {d.events.map((e, i) => {
            const bad = (e.status ?? 200) >= 500 || e.status === 0 || e.kind === 'error' || e.kind === 'crash'
            return (
              <li key={i} style={{ display: 'grid', gridTemplateColumns: '64px 14px minmax(0,1fr) auto', gap: 10, alignItems: 'start', padding: '6px 0', borderBottom: `1px solid ${C.line2}`, fontSize: 12.5 }}>
                <span style={{ color: C.ink3, fontVariantNumeric: 'tabular-nums' }}>+{num(e.ts - t0, 1)} s</span>
                <i style={{ width: 10, height: 10, marginTop: 4, borderRadius: '50%', background: bad ? C.bad : KIND_COLOR[e.kind] || C.ink3, display: 'block' }} />
                <span><b style={{ color: bad ? C.bad : C.ink }}>{KIND_NAME[e.kind] || e.kind}</b> {[e.name, e.path].filter(Boolean).join(' ')}{e.meta?.msg ? <span style={{ color: C.bad }}> {String(e.meta.msg).slice(0, 140)}</span> : null}</span>
                <span style={{ whiteSpace: 'nowrap', color: C.ink2, fontVariantNumeric: 'tabular-nums' }}>{e.kind === 'ai' ? `${tokens(e)} tokens, ${cost(e)}, ` : ''}{e.dur != null ? `${num(e.dur, 0)} ms ` : ''}{e.trace ? <button type="button" style={linkBtn} onClick={() => open({ view: 'trace', id: e.trace as string })}>trace</button> : null}</span>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}

export default function Drill({ stack, setStack, call, platform }: { stack: DrillSpec[]; setStack: (s: DrillSpec[]) => void; call: (p: string) => Promise<any>; platform: string }) {
  const spec = stack[stack.length - 1]
  const closeRef = useRef<HTMLButtonElement>(null)
  const open = useCallback((s: DrillSpec) => setStack([...stack, s]), [stack, setStack])
  useEffect(() => {
    if (!spec) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setStack(stack.slice(0, -1)) }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [spec, stack, setStack])
  if (!spec) return null
  const title = (s: DrillSpec) => s.view === 'metric' ? (s.title || s.metric) : s.view === 'trace' ? `Trace ${s.id.slice(0, 8)}` : s.view === 'session' ? `Session ${s.id.slice(0, 8)}` : s.title
  return (
    <div role="dialog" aria-modal="true" aria-label={title(spec)} onClick={e => { if (e.target === e.currentTarget) setStack([]) }} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(31,35,40,.35)', display: 'flex', justifyContent: 'flex-end' }}>
      <div style={{ background: C.bg, width: 'min(1100px,100%)', height: '100%', overflowY: 'auto', boxShadow: '-12px 0 40px rgba(31,35,40,.18)' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2, background: C.card, borderBottom: `1px solid ${C.line}`, padding: '12px 20px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12, color: C.ink3, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" style={linkBtn} onClick={() => setStack([])}>Production health</button>
            {stack.map((s, i) => <span key={i} style={{ display: 'inline-flex', gap: 6 }}><span>/</span>{i < stack.length - 1 ? <button type="button" style={linkBtn} onClick={() => setStack(stack.slice(0, i + 1))}>{title(s)}</button> : <span>{title(s)}</span>}</span>)}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 20, letterSpacing: -0.3 }}>{title(spec)}</h2>
            <button ref={closeRef} type="button" aria-label="Close" onClick={() => setStack([])} style={{ border: `1px solid ${C.line}`, background: C.card, borderRadius: 8, width: 34, height: 34, fontSize: 18, cursor: 'pointer', color: C.ink2 }}>×</button>
          </div>
        </div>
        <div style={{ padding: '16px 20px 32px' }}>
          {spec.view === 'metric' && <MetricView key={JSON.stringify(spec)} spec={spec} call={call} platform={platform} open={open} />}
          {spec.view === 'trace' && <TraceView key={spec.id} id={spec.id} call={call} open={open} />}
          {spec.view === 'session' && <SessionView key={spec.id} id={spec.id} call={call} open={open} />}
          {spec.view === 'static' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <section style={card}>
                <h3 style={h3}>Current value</h3>
                <div style={{ fontSize: 32, fontWeight: 850 }}>{spec.value || '–'}</div>
                <p style={{ ...hint, marginTop: 6 }}>{spec.note}</p>
                {spec.source && <p style={{ ...hint, margin: 0 }}>Source: {spec.source}</p>}
              </section>
              <section style={card}>
                <h3 style={h3}>Why there is no per-second chart</h3>
                <p style={{ fontSize: 13, color: C.ink2, margin: 0 }}>This item comes from a scheduled check, a store report or the database, not from the live event stream. It refreshes with the full report every minute, or when its job runs.</p>
                {spec.related && <p style={{ fontSize: 13, margin: '8px 0 0' }}><button type="button" style={linkBtn} onClick={() => open({ view: 'metric', metric: spec.related as string, title: 'Related live metric' })}>Open the related live metric</button></p>}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
