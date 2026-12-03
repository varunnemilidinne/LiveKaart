'use client'

// Incidents, feature flags and telemetry health tabs for /admin/ops.
// Data: /ops/incidents, /ops/admin/flags, /ops/coverage (admin only).

import { useCallback, useEffect, useState } from 'react'
import type { DrillSpec } from './Drill'

const C = {
  bg: '#f6f8fa', card: '#ffffff', ink: '#1f2328', ink2: '#57606a', ink3: '#6e7781', line: '#d0d7de', line2: '#eaeef2',
  blue: '#0969da', blueBg: '#ddf4ff', ok: '#1a7f37', okBg: '#dafbe1', warn: '#9a6700', warnBg: '#fff8c5', bad: '#cf222e', badBg: '#ffebe9',
}
type Call = (path: string, init?: RequestInit) => Promise<any>
const box: React.CSSProperties = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px', minWidth: 0 }
const h2: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase', color: C.ink2, margin: '0 0 4px' }
const hint: React.CSSProperties = { fontSize: 12, color: C.ink3, margin: '0 0 10px' }
const btn = (primary = false): React.CSSProperties => ({ padding: '6px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', border: `1px solid ${primary ? C.ink : C.line}`, background: primary ? C.ink : C.card, color: primary ? '#fff' : C.ink })
const link: React.CSSProperties = { border: 0, background: 'none', padding: 0, color: C.blue, cursor: 'pointer', font: 'inherit', textDecoration: 'underline', textUnderlineOffset: 2 }
const input: React.CSSProperties = { width: '100%', padding: '7px 10px', borderRadius: 8, border: `1px solid ${C.line}`, fontSize: 13, boxSizing: 'border-box', font: 'inherit' }
const when = (t?: number) => (t ? new Date(t * 1000).toLocaleString() : '–')
const dur = (a: number, b: number) => { const m = Math.max(0, Math.round((b - a) / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }

type Incident = {
  id: string; rule: string; title: string; metric: string; status: string; started: number; detected: number; last_seen: number; ended?: number
  value: number; worst: number; threshold: number; events: number; affected: Record<string, { key: string; n: number }[]>; traces: string[]
  release: { name: string; ts: number } | null; timeline: { at: number; what: string }[]; postmortem: Record<string, string>
}

const PM: [string, string][] = [['what', 'What happened'], ['why', 'Why it happened'], ['detection', 'Why it was not caught earlier'], ['impact', 'Who was affected and how much'], ['fix', 'What fixed it'], ['prevent', 'What stops it happening again'], ['owner', 'Owner']]

export function IncidentsView({ call, open }: { call: Call; open: (s: DrillSpec) => void }) {
  const [d, setD] = useState<{ incidents: Incident[]; rules: { id: string; title: string; threshold: number; min_events: number }[] } | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  const load = useCallback(async () => { try { setD(await call('/ops/incidents')) } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load') } }, [call])
  useEffect(() => { load(); const id = setInterval(load, 30000); return () => clearInterval(id) }, [load])
  const inc = d?.incidents.find(i => i.id === sel) || null
  useEffect(() => { setDraft(inc?.postmortem || {}) }, [sel]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (extra: Record<string, string> = {}) => {
    if (!inc) return
    try { await call(`/ops/incidents/${inc.id}`, { method: 'PUT', body: JSON.stringify({ ...draft, ...extra }) }); setMsg('Saved'); load() } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save') }
  }
  if (!d) return <p style={{ color: msg ? C.bad : C.ink2, fontSize: 13 }}>{msg || 'Loading incidents…'}</p>
  const openN = d.incidents.filter(i => i.status === 'open').length
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,420px),1fr))', gap: 16 }}>
      <section style={box}>
        <h2 style={h2}>Incidents</h2>
        <p style={hint}>Opened automatically when a rule breaks, resolved when it recovers. {openN ? `${openN} open now.` : 'Nothing open.'} Checked every minute while this page is open, and by the hourly and daily jobs.</p>
        {d.incidents.length === 0 ? <p style={{ fontSize: 13, color: C.ok, margin: 0 }}>No incidents yet.</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {d.incidents.map(i => (
              <button key={i.id} type="button" onClick={() => setSel(i.id)} style={{ textAlign: 'left', border: `1px solid ${sel === i.id ? C.blue : C.line2}`, borderLeft: `4px solid ${i.status === 'open' ? C.bad : i.status === 'acknowledged' ? C.warn : C.ok}`, borderRadius: 10, background: C.card, padding: '8px 10px', cursor: 'pointer', font: 'inherit' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: 13 }}>{i.title}</b><span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: i.status === 'open' ? C.bad : i.status === 'acknowledged' ? C.warn : C.ok }}>{i.status}</span></div>
                <div style={{ fontSize: 12, color: C.ink2 }}>{when(i.detected)} · lasted {dur(i.started, i.ended || i.last_seen)} · worst {i.worst} (limit {i.threshold})</div>
              </button>
            ))}
          </div>
        )}
        <h2 style={{ ...h2, marginTop: 16 }}>Rules</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}><tbody>
          {d.rules.map(r => <tr key={r.id}><td style={{ padding: '4px 0', borderBottom: `1px solid ${C.line2}` }}>{r.title}</td><td style={{ padding: '4px 0', borderBottom: `1px solid ${C.line2}`, color: C.ink3, textAlign: 'right' }}>needs {r.min_events}+ events</td></tr>)}
        </tbody></table>
      </section>
      <section style={box}>
        {!inc ? <p style={{ fontSize: 13, color: C.ink3, margin: 0 }}>Pick an incident to see who was affected, its traces, the release before it, and to write the postmortem.</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div><h2 style={h2}>{inc.title}</h2><p style={{ ...hint, margin: 0 }}>Started about {when(inc.started)}, detected {when(inc.detected)}{inc.ended ? `, resolved ${when(inc.ended)}` : ''}. Now {inc.value}, worst {inc.worst}, limit {inc.threshold}, {inc.events} events.</p></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" style={btn(true)} onClick={() => open({ view: 'metric', metric: inc.metric, title: inc.title })}>Open the chart</button>
              {inc.status === 'open' && <button type="button" style={btn()} onClick={() => save({ status: 'acknowledged' })}>Acknowledge</button>}
              {inc.status !== 'resolved' && <button type="button" style={btn()} onClick={() => save({ status: 'resolved' })}>Mark resolved</button>}
            </div>
            {inc.release && <p style={{ fontSize: 12.5, margin: 0, background: C.warnBg, borderRadius: 8, padding: '6px 10px' }}>Most recent change before it: <b>{inc.release.name}</b> at {when(inc.release.ts)}.</p>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8 }}>
              {Object.entries(inc.affected || {}).map(([dim, rows]) => (
                <div key={dim} style={{ background: C.bg, borderRadius: 10, padding: '8px 10px' }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', color: C.ink3 }}>{dim}</span>
                  {rows.length ? rows.map(r => <div key={r.key} style={{ fontSize: 12.5, display: 'flex', justifyContent: 'space-between', gap: 6 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.key}</span><span style={{ color: C.ink3 }}>{r.n}</span></div>) : <div style={{ fontSize: 12, color: C.ink3 }}>–</div>}
                </div>
              ))}
            </div>
            {inc.traces.length > 0 && <p style={{ fontSize: 12.5, margin: 0 }}>Sample traces: {inc.traces.map((t, k) => <span key={t}>{k ? ', ' : ''}<button type="button" style={link} onClick={() => open({ view: 'trace', id: t })}>{t.slice(0, 8)}</button></span>)}</p>}
            <div>
              <h2 style={h2}>Timeline</h2>
              {inc.timeline.map((t, k) => <div key={k} style={{ fontSize: 12.5, color: C.ink2 }}>{when(t.at)}: {t.what}</div>)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 style={h2}>Postmortem</h2>
              {PM.map(([k, l]) => (
                <label key={k} htmlFor={`pm-${k}`} style={{ fontSize: 12, fontWeight: 600, display: 'flex', flexDirection: 'column', gap: 4 }}>{l}
                  {k === 'owner' ? <input id={`pm-${k}`} style={input} value={draft[k] || ''} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />
                    : <textarea id={`pm-${k}`} rows={2} style={{ ...input, resize: 'vertical' }} value={draft[k] || ''} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />}
                </label>
              ))}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><button type="button" style={btn(true)} onClick={() => save()}>Save postmortem</button>{msg && <span style={{ fontSize: 12, color: C.ink3 }}>{msg}</span>}</div>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

type Flag = { description: string; enabled: boolean; percent: number; platforms: string[]; min_version: string; updated_at: number; updated_by: string; history?: { at: number; by: string; enabled: boolean; percent: number }[] }
const STEPS = [0, 1, 5, 10, 25, 50, 100]

export function FlagsView({ call, open }: { call: Call; open: (s: DrillSpec) => void }) {
  const [d, setD] = useState<{ flags: Record<string, Flag>; exposure: Record<string, { on: number; off: number }> } | null>(null)
  const [msg, setMsg] = useState('')
  const [nf, setNf] = useState({ name: '', description: '' })
  const load = useCallback(async () => { try { setD(await call('/ops/admin/flags')) } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load') } }, [call])
  useEffect(() => { load() }, [load])
  const put = async (name: string, body: Partial<Flag>) => {
    try { await call(`/ops/admin/flags/${name}`, { method: 'PUT', body: JSON.stringify(body) }); setMsg(`Saved ${name}`); load() } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save') }
  }
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const del = async (name: string) => { try { await call(`/ops/admin/flags/${name}`, { method: 'DELETE' }); setConfirmDel(null); load() } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not delete') } }
  if (!d) return <p style={{ color: msg ? C.bad : C.ink2, fontSize: 13 }}>{msg || 'Loading flags…'}</p>
  const names = Object.keys(d.flags).sort()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section style={box}>
        <h2 style={h2}>Feature flags and staged rollouts</h2>
        <p style={hint}>Turn a feature on for a share of sessions, then compare every metric with it on and off. Roll out 1%, 5%, 10%, 25%, 50%, then 100%, checking the comparison at each step. In code: <code>await flag(&apos;name&apos;)</code> from <code>website/app/lib/flags.ts</code> or <code>mobile/lib/flags.ts</code>.</p>
        <form onSubmit={e => { e.preventDefault(); if (nf.name) put(nf.name.trim(), { description: nf.description, enabled: false, percent: 0 }).then(() => setNf({ name: '', description: '' })) }} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,220px) minmax(0,1fr) auto', gap: 8, alignItems: 'end' }}>
          <label htmlFor="flag-name" style={{ fontSize: 12, fontWeight: 600 }}>New flag name<input id="flag-name" style={input} placeholder="new_compare_view" value={nf.name} onChange={e => setNf({ ...nf, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} /></label>
          <label htmlFor="flag-desc" style={{ fontSize: 12, fontWeight: 600 }}>What it turns on<input id="flag-desc" style={input} value={nf.description} onChange={e => setNf({ ...nf, description: e.target.value })} /></label>
          <button type="submit" style={btn(true)}>Add flag</button>
        </form>
        {msg && <p style={{ fontSize: 12, color: C.ink3, margin: '8px 0 0' }}>{msg}</p>}
      </section>
      {names.length === 0 && <p style={{ fontSize: 13, color: C.ink3 }}>No flags yet. Add one above; it starts off at 0%.</p>}
      {names.map(n => {
        const f = d.flags[n], ex = d.exposure[n] || { on: 0, off: 0 }
        return (
          <section key={n} style={box}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <div><b style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}>{n}</b> <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: f.enabled ? C.ok : C.ink3, marginLeft: 6 }}>{f.enabled ? `on for ${f.percent}%` : 'off'}</span><div style={{ fontSize: 12.5, color: C.ink2 }}>{f.description || 'No description'}</div></div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" style={btn(!f.enabled)} onClick={() => put(n, { enabled: !f.enabled })}>{f.enabled ? 'Turn off' : 'Turn on'}</button>
                {confirmDel === n ? <><button type="button" style={{ ...btn(), color: C.bad, borderColor: C.bad }} onClick={() => del(n)}>Delete {n}</button><button type="button" style={btn()} onClick={() => setConfirmDel(null)}>Keep</button></> : <button type="button" style={btn()} onClick={() => setConfirmDel(n)}>Delete</button>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '10px 0' }}>
              <span style={{ fontSize: 12, color: C.ink3 }}>Rollout</span>
              {STEPS.map(p => <button key={p} type="button" aria-pressed={f.percent === p} onClick={() => put(n, { percent: p })} style={{ padding: '4px 10px', borderRadius: 99, fontSize: 12, fontWeight: 700, cursor: 'pointer', background: f.percent === p ? C.ink : C.card, color: f.percent === p ? '#fff' : C.ink2, border: `1px solid ${f.percent === p ? C.ink : C.line}` }}>{p}%</button>)}
              <span style={{ fontSize: 12, color: C.ink3, marginLeft: 8 }}>Platforms</span>
              {['web', 'ios', 'android'].map(p => { const on = !f.platforms.length || f.platforms.includes(p); return (
                <label key={p} style={{ fontSize: 12.5, display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={on} onChange={() => { const cur = f.platforms.length ? f.platforms : ['web', 'ios', 'android']; const next = on ? cur.filter(x => x !== p) : [...cur, p]; put(n, { platforms: next.length === 3 ? [] : next }) }} />{p}</label>) })}
              <label htmlFor={`mv-${n}`} style={{ fontSize: 12, color: C.ink3, display: 'inline-flex', gap: 4, alignItems: 'center' }}>Min app version<input id={`mv-${n}`} defaultValue={f.min_version} onBlur={e => { if (e.target.value !== f.min_version) put(n, { min_version: e.target.value }) }} style={{ ...input, width: 90 }} placeholder="1.1.1" /></label>
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
              <span>Sessions that saw it, 7 d: <b>{ex.on}</b> on, <b>{ex.off}</b> off</span>
              <span style={{ color: C.ink3 }}>Compare with it on:</span>
              {([['api_errors', 'errors'], ['api_latency', 'API speed'], ['search_to_store', 'conversion'], ['errors', 'crashes'], ['ai_cost', 'AI cost']] as [string, string][]).map(([m, l]) => (
                <span key={m} style={{ display: 'inline-flex', gap: 4 }}><button type="button" style={link} onClick={() => open({ view: 'metric', metric: m, title: `${l}, ${n} on`, filters: { flag: `${n}=on` } })}>{l} on</button>/<button type="button" style={link} onClick={() => open({ view: 'metric', metric: m, title: `${l}, ${n} off`, filters: { flag: `${n}=off` } })}>off</button></span>
              ))}
            </div>
            {f.history && f.history.length > 0 && <p style={{ fontSize: 11.5, color: C.ink3, margin: '8px 0 0' }}>History: {f.history.slice(-5).map(h => `${new Date(h.at * 1000).toLocaleDateString()} ${h.enabled ? h.percent + '%' : 'off'} by ${h.by}`).join(' · ')}</p>}
          </section>
        )
      })}
    </div>
  )
}

export function TelemetryView({ call }: { call: Call }) {
  const [d, setD] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const load = useCallback(async () => { try { setD(await call('/ops/coverage')) } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load') } }, [call])
  useEffect(() => { load(); const id = setInterval(load, 15000); return () => clearInterval(id) }, [load])
  if (!d) return <p style={{ color: msg ? C.bad : C.ink2, fontSize: 13 }}>{msg || 'Loading…'}</p>
  const pct = d.trace_match_pct
  const b = d.beacon || {}
  const rejected = (b.rejected_size || 0) + (b.rejected_json || 0) + (b.rejected_shape || 0) + (b.rejected_rate || 0)
  const tile = (label: string, value: string, sub: string, bad = false) => (
    <div style={{ ...box, borderColor: bad ? C.bad : C.line }}><div style={{ fontSize: 12, color: C.ink2, fontWeight: 600 }}>{label}</div><div style={{ fontSize: 22, fontWeight: 850, color: bad ? C.bad : C.ink }}>{value}</div><div style={{ fontSize: 11.5, color: C.ink3 }}>{sub}</div></div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p style={{ ...hint, margin: 0 }}>Whether monitoring itself is complete. If these slip, the rest of the dashboard is missing data.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 10 }}>
        {tile('App calls that reached the server', pct === null ? '–' : `${pct}%`, `${d.matched} of ${d.device_calls} app calls to the API in the last hour have a matching server record`, pct !== null && pct < 95)}
        {tile('Beacons accepted', String(b.accepted || 0), `${rejected} rejected in this server instance (size, bad JSON, shape, rate limit)`, rejected > (b.accepted || 0) * 0.02)}
        {tile('Events lost', String(d.dropped_in_instance || 0), d.last_write_error ? `Last write error: ${d.last_write_error}` : 'No write errors in this instance', (d.dropped_in_instance || 0) > 0)}
        {tile('Unknown or late events', `${b.unknown_kind || 0} / ${b.late_or_future || 0}`, 'Unknown event types dropped / timestamps too old or in the future, reset to now', false)}
        {tile('Server requests from the app', String(d.server_app_reqs), `iOS and Android, last hour. Website: ${d.server_web_reqs} server-side, ${d.web_calls} seen by browsers`, false)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,380px),1fr))', gap: 16 }}>
        <section style={box}>
          <h2 style={h2}>Freshness by source</h2>
          <p style={hint}>Time since the newest event from each source. A source that goes quiet while people use LiveKaart means its tracker stopped sending.</p>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}><thead><tr>{['Source', 'Newest event', 'Last hour'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 10.5, textTransform: 'uppercase', color: C.ink3, padding: '4px 0', borderBottom: `1px solid ${C.line}` }}>{h}</th>)}</tr></thead>
            <tbody>{d.sources.map((s: any) => <tr key={s.source}><td style={{ padding: '5px 0', borderBottom: `1px solid ${C.line2}` }}>{s.source}</td><td style={{ borderBottom: `1px solid ${C.line2}`, color: s.age_s > 3600 ? C.warn : C.ink }}>{s.age_s < 60 ? `${Math.round(s.age_s)} s ago` : s.age_s < 3600 ? `${Math.round(s.age_s / 60)} min ago` : s.age_s < 86400 ? `${Math.round(s.age_s / 3600)} h ago` : `${Math.round(s.age_s / 86400)} d ago`}</td><td style={{ borderBottom: `1px solid ${C.line2}` }}>{s.last_hour}</td></tr>)}</tbody></table>
        </section>
        <section style={box}>
          <h2 style={h2}>Events by type, last hour</h2>
          {d.kinds.length === 0 ? <p style={{ fontSize: 13, color: C.ink3, margin: 0 }}>No events in the last hour.</p> : d.kinds.map((k: any) => { const mx = Math.max(...d.kinds.map((x: any) => x.n)); return (
            <div key={k.kind} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 70px', gap: 8, fontSize: 12.5, alignItems: 'center', marginBottom: 4 }}>
              <div style={{ position: 'relative', padding: '3px 8px', borderRadius: 5, overflow: 'hidden' }}><i style={{ position: 'absolute', inset: 0, width: `${(k.n / mx) * 100}%`, background: C.blueBg }} /><span style={{ position: 'relative' }}>{k.kind}</span></div>
              <span style={{ textAlign: 'right' }}>{k.n}</span>
            </div>) })}
        </section>
      </div>
    </div>
  )
}
