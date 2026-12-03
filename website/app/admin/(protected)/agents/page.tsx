'use client'

import React, { useEffect, useState } from 'react'
import {
  AreaChart, Area, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts'

type AgentStat = {
  name: string
  label: string
  runs_28d: number
  runs_7d: number
  success_rate: number
  avg_duration_ms: number
  accuracy_pct: number | null
  total_processed: number
}

type Totals = {
  runs_7d: number
  runs_28d: number
  overall_success: number
  total_processed: number
  overall_accuracy: number | null
}

type MetricsData = {
  agents: AgentStat[]
  totals: Totals
  series: Record<string, number | string | null>[]
}

const AGENT_META: Record<string, { color: string; icon: string; group: string; accuracy_label: string }> = {
  parse_flyer:     { color: '#FF6B35', icon: 'M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2zM12 9a4 4 0 100 8 4 4 0 000-8z', group: 'Admin AI',   accuracy_label: 'Deals kept / extracted' },
  deal_match:      { color: '#7c3aed', icon: 'M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0',                                            group: 'Admin AI',   accuracy_label: 'Notifications acted on' },
  ai_product_fill: { color: '#0ea5e9', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',                                              group: 'Admin AI',   accuracy_label: 'Fields accepted / filled' },
  voice_search:    { color: '#f59e0b', icon: 'M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8',                    group: 'Mobile',     accuracy_label: 'Queries with results' },
  text_search:     { color: '#10b981', icon: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z',                                                                   group: 'Mobile',     accuracy_label: 'Searches with results' },
  tts:             { color: '#ec4899', icon: 'M11 5L6 9H2v6h4l5 4V5zM19.07 4.93a10 10 0 010 14.14M15.54 8.46a5 5 0 010 7.07',                                 group: 'Mobile',     accuracy_label: 'Successful speech generations' },
}

const GROUPS = ['Admin AI', 'Mobile']

const LAYER_STEPS = [
  { layer: 1, title: 'Extraction',        desc: 'Raw AI extraction from input — fast, broad, captures everything including noise.',                                      color: '#FF6B35' },
  { layer: 2, title: 'Validation',         desc: 'Second agent checks Layer 1 output for errors: wrong prices, bad categories, duplicates.',                              color: '#7c3aed' },
  { layer: 3, title: 'Enrichment',         desc: 'Fills missing fields, normalizes units, adds descriptions. Makes output complete.',                                     color: '#0ea5e9' },
  { layer: 4, title: 'Confidence Scoring', desc: 'Each item gets a 0–100 confidence score. Low-confidence items flagged for human review before publishing.',             color: '#4ade80' },
]

const TOOLTIP = {
  contentStyle: { background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 8, color: '#f0e6d6', fontSize: 12 },
  labelStyle:   { color: '#8b6e58', marginBottom: 4 },
}

function KpiCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: '20px 24px', flex: 1 }}>
      <div style={{ color: '#8b6e58', fontSize: 11, fontWeight: 600, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</div>
      <div style={{ color: color ?? '#f0e6d6', fontWeight: 800, fontSize: '2rem', lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ color: '#5c3d2e', fontSize: 12, marginTop: 6 }}>{sub}</div>}
    </div>
  )
}

function AgentCard({ agent }: { agent: AgentStat }) {
  const meta  = AGENT_META[agent.name]
  const color = meta?.color ?? '#FF6B35'
  const accLabel = meta?.accuracy_label ?? 'Accuracy'

  const successColor = agent.success_rate >= 90 ? '#4ade80' : agent.success_rate >= 70 ? '#fbbf24' : '#f87171'
  const accColor     = agent.accuracy_pct == null ? '#5c3d2e' : agent.accuracy_pct >= 80 ? '#4ade80' : agent.accuracy_pct >= 60 ? '#fbbf24' : '#f87171'

  return (
    <div style={{ background: '#1a0a0f', border: `1px solid ${color}33`, borderRadius: 14, padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, background: `${color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <svg width="16" height="16" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
            <path d={meta?.icon ?? ''}/>
          </svg>
        </div>
        <div>
          <div style={{ color: '#f0e6d6', fontWeight: 700, fontSize: 14 }}>{agent.label}</div>
          <div style={{ color: '#5c3d2e', fontSize: 11 }}>{meta?.group}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
        <div style={{ background: '#120508', borderRadius: 8, padding: '10px 12px' }}>
          <div style={{ color: '#5c3d2e', fontSize: 10, fontWeight: 600, marginBottom: 3 }}>RUNS 7D</div>
          <div style={{ color: '#f0e6d6', fontWeight: 800, fontSize: 20 }}>{agent.runs_7d}</div>
          <div style={{ color: '#5c3d2e', fontSize: 10 }}>{agent.runs_28d} in 28d</div>
        </div>
        <div style={{ background: '#120508', borderRadius: 8, padding: '10px 12px' }}>
          <div style={{ color: '#5c3d2e', fontSize: 10, fontWeight: 600, marginBottom: 3 }}>SUCCESS</div>
          <div style={{ color: successColor, fontWeight: 800, fontSize: 20 }}>{agent.success_rate}%</div>
          <div style={{ color: '#5c3d2e', fontSize: 10 }}>no errors</div>
        </div>
      </div>

      <div style={{ background: '#120508', borderRadius: 8, padding: '10px 12px', marginBottom: 10 }}>
        <div style={{ color: '#5c3d2e', fontSize: 10, fontWeight: 600, marginBottom: 3 }}>ACCURACY — {accLabel.toUpperCase()}</div>
        <div style={{ color: accColor, fontWeight: 800, fontSize: 24 }}>
          {agent.accuracy_pct != null ? `${agent.accuracy_pct}%` : '—'}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid #200d14' }}>
        <span style={{ color: '#5c3d2e', fontSize: 12 }}>Avg response</span>
        <span style={{ color: '#f0e6d6', fontSize: 12, fontWeight: 600 }}>
          {agent.avg_duration_ms > 0 ? `${(agent.avg_duration_ms / 1000).toFixed(1)}s` : '—'}
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 6 }}>
        <span style={{ color: '#5c3d2e', fontSize: 12 }}>Total processed</span>
        <span style={{ color: '#f0e6d6', fontSize: 12, fontWeight: 600 }}>{agent.total_processed.toLocaleString()}</span>
      </div>
    </div>
  )
}

export default function AgentsPage() {
  const [data, setData]         = useState<MetricsData | null>(null)
  const [loading, setLoading]   = useState(true)
  const [apiError, setApiError] = useState('')
  const [tab, setTab]           = useState<'runs' | 'accuracy'>('runs')
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [refreshing, setRefreshing]   = useState(false)

  const fetchMetrics = React.useCallback((isBackground = false) => {
    if (isBackground) setRefreshing(true)
    const token = localStorage.getItem('lk_admin_token') || ''
    return fetch('/api/admin/agents', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        if (d?.error) { setApiError(d.error); return }
        if (!d?.totals) { setApiError('Unexpected response'); return }
        setData(d)
        setLastUpdated(new Date())
        setApiError('')
      })
      .catch(e => setApiError(e.message))
      .finally(() => { setLoading(false); setRefreshing(false) })
  }, [])

  useEffect(() => {
    fetchMetrics()
    const interval = setInterval(() => fetchMetrics(true), 30000)
    return () => clearInterval(interval)
  }, [fetchMetrics])

  const empty = !data?.totals || data.totals.runs_28d === 0

  return (
    <div style={{ padding: 32, maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: '#f0e6d6', marginBottom: 4 }}>Agent Metrics</h1>
          <p style={{ color: '#8b6e58', fontSize: 14 }}>Performance across all AI agents and models — last 28 days</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingTop: 4 }}>
          {lastUpdated && (
            <span style={{ color: '#5c3d2e', fontSize: 12 }}>
              Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 20, padding: '5px 12px' }}>
            <div style={{
              width: 7, height: 7, borderRadius: '50%',
              background: refreshing ? '#fbbf24' : '#4ade80',
              boxShadow: refreshing ? 'none' : '0 0 6px #4ade80',
              animation: refreshing ? 'none' : 'livepulse 2s ease-in-out infinite',
            }} />
            <span style={{ color: refreshing ? '#fbbf24' : '#4ade80', fontSize: 11, fontWeight: 700 }}>
              {refreshing ? 'UPDATING' : 'LIVE'}
            </span>
          </div>
          <button onClick={() => fetchMetrics(true)} style={{ background: 'transparent', border: '1px solid #3d1a28', borderRadius: 8, padding: '5px 12px', color: '#8b6e58', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
            Refresh
          </button>
        </div>
      </div>
      <style>{`@keyframes livepulse { 0%,100%{opacity:1} 50%{opacity:0.4} }`}</style>

      {loading && <div style={{ color: '#5c3d2e', fontSize: 14, padding: 40, textAlign: 'center' }}>Loading metrics...</div>}

      {!loading && apiError && (
        <div style={{ background: 'rgba(107,26,50,0.2)', border: '1px solid rgba(107,26,50,0.5)', borderRadius: 12, padding: '16px 20px', marginBottom: 28, color: '#fca5a5', fontSize: 14 }}>
          <strong>Database table not set up yet.</strong> Run the migration first:<br />
          <code style={{ display: 'block', marginTop: 8, color: '#f0e6d6', fontSize: 13, background: '#120508', padding: '8px 12px', borderRadius: 6 }}>
            python3 database/scripts/migrate_agent_logs.py YOUR_DB_PASSWORD
          </code>
          <div style={{ color: '#8b6e58', fontSize: 12, marginTop: 8 }}>Error: {apiError}</div>
        </div>
      )}

      {!loading && data && (
        <>
          {/* KPI row */}
          <div style={{ display: 'flex', gap: 16, marginBottom: 28 }}>
            <KpiCard label="Total Runs (7d)"      value={data.totals.runs_7d}           sub={`${data.totals.runs_28d} in 28 days`} />
            <KpiCard label="Overall Accuracy"      value={data.totals.overall_accuracy != null ? `${data.totals.overall_accuracy}%` : '—'} sub="avg across all agents" color="#4ade80" />
            <KpiCard label="Items Processed (28d)" value={data.totals.total_processed.toLocaleString()} sub="outputs across all agents" />
            <KpiCard label="Success Rate"           value={`${data.totals.overall_success}%`} sub="runs with no errors" color={data.totals.overall_success >= 90 ? '#4ade80' : '#fbbf24'} />
          </div>

          {/* Per-group agent cards */}
          {GROUPS.map(group => {
            const groupAgents = data.agents.filter(a => AGENT_META[a.name]?.group === group)
            return (
              <div key={group} style={{ marginBottom: 28 }}>
                <div style={{ color: '#8b6e58', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>{group} agents</div>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${groupAgents.length}, 1fr)`, gap: 16 }}>
                  {groupAgents.map(a => <AgentCard key={a.name} agent={a} />)}
                </div>
              </div>
            )
          })}

          {/* Trend chart */}
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: '20px 24px', marginBottom: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: 15, margin: 0 }}>28-Day Trend</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['runs', 'accuracy'] as const).map(t => (
                  <button key={t} onClick={() => setTab(t)} style={{
                    padding: '5px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                    background: tab === t ? '#FF6B35' : 'transparent',
                    color: tab === t ? '#fff' : '#8b6e58',
                  }}>
                    {t === 'runs' ? 'Runs per day' : 'Accuracy %'}
                  </button>
                ))}
              </div>
            </div>

            {empty ? (
              <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#5c3d2e', fontSize: 14 }}>
                No agent runs yet — charts will populate as agents are used.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                {tab === 'runs' ? (
                  <AreaChart data={data.series} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#200d14" />
                    <XAxis dataKey="date" tick={{ fill: '#5c3d2e', fontSize: 11 }} tickLine={false} interval={3} />
                    <YAxis tick={{ fill: '#5c3d2e', fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip {...TOOLTIP} />
                    <Legend wrapperStyle={{ paddingTop: 12, fontSize: 11, color: '#8b6e58' }} />
                    {Object.entries(AGENT_META).map(([key, meta]) => (
                      <Area key={key} type="monotone" dataKey={key} name={data.agents.find(a => a.name === key)?.label ?? key}
                        stroke={meta.color} fill={`${meta.color}18`} strokeWidth={2} dot={false} />
                    ))}
                  </AreaChart>
                ) : (
                  <LineChart data={data.series} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#200d14" />
                    <XAxis dataKey="date" tick={{ fill: '#5c3d2e', fontSize: 11 }} tickLine={false} interval={3} />
                    <YAxis tick={{ fill: '#5c3d2e', fontSize: 11 }} tickLine={false} axisLine={false} unit="%" domain={[0, 100]} />
                    <Tooltip {...TOOLTIP} formatter={(v: any) => v != null ? `${v}%` : '—'} />
                    <Legend wrapperStyle={{ paddingTop: 12, fontSize: 11, color: '#8b6e58' }} />
                    {Object.entries(AGENT_META).map(([key, meta]) => (
                      <Line key={key} type="monotone" dataKey={`${key}_acc`} name={data.agents.find(a => a.name === key)?.label ?? key}
                        stroke={meta.color} strokeWidth={2} dot={false} connectNulls />
                    ))}
                  </LineChart>
                )}
              </ResponsiveContainer>
            )}
          </div>

          {/* Full breakdown table */}
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: '20px 24px', marginBottom: 28 }}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Full Breakdown</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #3d1a28' }}>
                  {['Agent', 'Group', 'Runs 7d', 'Runs 28d', 'Success', 'Accuracy', 'Avg Speed', 'Processed'].map(h => (
                    <th key={h} style={{ padding: '8px 12px', color: '#8b6e58', fontWeight: 600, fontSize: 11, textAlign: h === 'Agent' || h === 'Group' ? 'left' : 'center', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.agents.map(a => {
                  const meta = AGENT_META[a.name]
                  const succColor = a.success_rate >= 90 ? '#4ade80' : a.success_rate >= 70 ? '#fbbf24' : '#f87171'
                  const accColor  = a.accuracy_pct == null ? '#5c3d2e' : a.accuracy_pct >= 80 ? '#4ade80' : a.accuracy_pct >= 60 ? '#fbbf24' : '#f87171'
                  return (
                    <tr key={a.name} style={{ borderBottom: '1px solid #200d14' }}>
                      <td style={{ padding: '12px 12px', color: '#f0e6d6', fontWeight: 600 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 8, height: 8, borderRadius: '50%', background: meta?.color ?? '#FF6B35', flexShrink: 0 }} />
                          {a.label}
                        </div>
                      </td>
                      <td style={{ padding: '12px 12px', color: '#8b6e58', fontSize: 12 }}>{meta?.group}</td>
                      <td style={{ padding: '12px 12px', color: '#f0e6d6', textAlign: 'center', fontWeight: 600 }}>{a.runs_7d}</td>
                      <td style={{ padding: '12px 12px', color: '#8b6e58', textAlign: 'center' }}>{a.runs_28d}</td>
                      <td style={{ padding: '12px 12px', textAlign: 'center' }}>
                        <span style={{ color: succColor, fontWeight: 700 }}>{a.success_rate}%</span>
                      </td>
                      <td style={{ padding: '12px 12px', textAlign: 'center' }}>
                        <span style={{ color: accColor, fontWeight: 700 }}>
                          {a.accuracy_pct != null ? `${a.accuracy_pct}%` : '—'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 12px', color: '#f0e6d6', textAlign: 'center' }}>
                        {a.avg_duration_ms > 0 ? `${(a.avg_duration_ms / 1000).toFixed(1)}s` : '—'}
                      </td>
                      <td style={{ padding: '12px 12px', color: '#f0e6d6', textAlign: 'center' }}>{a.total_processed.toLocaleString()}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Layered Architecture */}
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 24 }}>
        <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: 15, marginBottom: 6 }}>How to Build More Accurate Agents — Layered Architecture</h2>
        <p style={{ color: '#8b6e58', fontSize: 13, marginBottom: 24 }}>
          Stack agents in layers. Each layer refines the previous output. More layers = higher accuracy. All 6 LiveKaart agents are currently at Layer 1.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 20 }}>
          {LAYER_STEPS.map(step => (
            <div key={step.layer} style={{ background: '#120508', border: `1px solid ${step.color}33`, borderRadius: 12, padding: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <div style={{ width: 24, height: 24, borderRadius: '50%', background: `${step.color}20`, border: `1px solid ${step.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, color: step.color, flexShrink: 0 }}>
                  {step.layer}
                </div>
                <span style={{ color: step.color, fontWeight: 700, fontSize: 12 }}>{step.title}</span>
              </div>
              <p style={{ color: '#8b6e58', fontSize: 12, lineHeight: 1.6, margin: 0 }}>{step.desc}</p>
            </div>
          ))}
        </div>

        <div style={{ background: '#120508', borderRadius: 10, border: '1px solid #3d1a28', padding: '14px 16px' }}>
          <div style={{ color: '#f0e6d6', fontWeight: 600, fontSize: 13, marginBottom: 10 }}>Highest-impact next upgrades per agent:</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { agent: 'Parse Flyer AI',     color: '#FF6B35', next: 'Add Layer 2 validator: check price is numeric, category exists in allowed list, no duplicate deal names' },
              { agent: 'Voice Search',        color: '#f59e0b', next: 'Add Layer 2 intent classifier: detect if query is a deal search vs action (add to cart) before hitting the chat agent' },
              { agent: 'Deal Match Agent',    color: '#7c3aed', next: 'Add Layer 2 relevance scorer: rank matches by user purchase history before sending notifications' },
              { agent: 'AI Product Fill',     color: '#0ea5e9', next: 'Add Layer 2 database cross-check: validate extracted category against known product catalog' },
              { agent: 'Text Search',         color: '#10b981', next: 'Add Layer 2 spell-corrector + synonym expander before passing query to the deals API' },
              { agent: 'TTS',                 color: '#ec4899', next: 'Add caching layer: same spoken text within 1 hour returns cached audio instead of calling OpenAI again' },
            ].map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: r.color, marginTop: 6, flexShrink: 0 }} />
                <div>
                  <span style={{ color: r.color, fontWeight: 600, fontSize: 13 }}>{r.agent} </span>
                  <span style={{ color: '#8b6e58', fontSize: 13 }}>{r.next}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
