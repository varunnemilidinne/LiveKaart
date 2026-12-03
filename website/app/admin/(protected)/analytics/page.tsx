'use client'
import { useEffect, useState } from 'react'

function weekLabel(weeksAgo: number) {
  const d = new Date()
  d.setDate(d.getDate() - weeksAgo * 7)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function countByWeek(rows: { created_at: string }[], weeks = 8) {
  const buckets: number[] = Array(weeks).fill(0)
  const now = Date.now()
  for (const r of rows) {
    const age = (now - new Date(r.created_at).getTime()) / (7 * 24 * 60 * 60 * 1000)
    const bucket = Math.floor(age)
    if (bucket >= 0 && bucket < weeks) buckets[bucket]++
  }
  return buckets.reverse()
}

type Rows = {
  users: { created_at: string }[]
  deals: { created_at: string; status: string; store_name: string | null }[]
  stores: { created_at: string; name: string; city: string | null; verified: boolean }[]
  flyers: { created_at: string }[]
}

// The rows load after sign-in from /api/admin/analytics, which checks the admin token on the server.
// Nothing here reads the database while the site is built, so no admin data lands in a public file.
export default function AdminAnalytics() {
  const WEEKS = 8
  const [rows, setRows] = useState<Rows | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch('/api/admin/analytics', { headers: { Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` } })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setRows)
      .catch(() => setFailed(true))
  }, [])
  if (!rows) {
    return (
      <div style={{ padding: 32 }}>
        <p style={{ color: '#8b6e58', fontSize: '0.88rem' }}>{failed ? 'Could not load analytics. Sign in again.' : 'Loading...'}</p>
      </div>
    )
  }
  const { users, deals, stores, flyers } = rows

  const userWeeks   = countByWeek(users, WEEKS)
  const dealWeeks   = countByWeek(deals  ?? [], WEEKS)
  const storeWeeks  = countByWeek(stores ?? [], WEEKS)

  const thisWeek  = (arr: number[]) => arr[WEEKS - 1]
  const lastWeek  = (arr: number[]) => arr[WEEKS - 2]
  const delta     = (now: number, prev: number) => prev === 0 ? null : Math.round(((now - prev) / prev) * 100)

  const totalUsers  = users.length
  const totalDeals  = deals?.length  ?? 0
  const totalStores = stores?.length ?? 0
  const totalFlyers = flyers?.length ?? 0
  const approvedDeals = deals?.filter(d => d.status === 'approved').length ?? 0
  const pendingDeals  = deals?.filter(d => d.status === 'pending').length  ?? 0

  // Top stores by deal count
  const dealsByStore: Record<string, number> = {}
  for (const d of deals ?? []) {
    if (d.store_name) dealsByStore[d.store_name] = (dealsByStore[d.store_name] ?? 0) + 1
  }
  const topStores = Object.entries(dealsByStore).sort((a, b) => b[1] - a[1]).slice(0, 6)

  const BAR_H = 60
  const barChart = (data: number[], color: string) => {
    const max = Math.max(...data, 1)
    return (
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: BAR_H }}>
        {data.map((v, i) => (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <div style={{ width: '100%', background: color, borderRadius: '3px 3px 0 0', height: Math.max(2, (v / max) * BAR_H), opacity: i === data.length - 1 ? 1 : 0.5 }} />
          </div>
        ))}
      </div>
    )
  }

  const card = (label: string, total: number, weeks: number[], color: string, sub?: string) => {
    const tw = thisWeek(weeks); const lw = lastWeek(weeks); const d = delta(tw, lw)
    return (
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
          <div>
            <p style={{ color: '#8b6e58', fontSize: '0.78rem', fontWeight: 600, marginBottom: 4 }}>{label}</p>
            <p style={{ color: '#f0e6d6', fontWeight: 800, fontSize: '2rem', lineHeight: 1 }}>{total}</p>
            {sub && <p style={{ color: '#8b6e58', fontSize: '0.7rem', marginTop: 4 }}>{sub}</p>}
          </div>
          <div style={{ textAlign: 'right' }}>
            <p style={{ color: '#8b6e58', fontSize: '0.7rem', marginBottom: 2 }}>This week</p>
            <p style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.1rem' }}>+{tw}</p>
            {d !== null && (
              <p style={{ fontSize: '0.68rem', fontWeight: 700, color: d >= 0 ? '#4ade80' : '#f87171' }}>
                {d >= 0 ? '+' : ''}{d}% vs last week
              </p>
            )}
          </div>
        </div>
        {barChart(weeks, color)}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
          <span style={{ color: '#5c3d2e', fontSize: '0.6rem' }}>{weekLabel(WEEKS - 1)}</span>
          <span style={{ color: '#5c3d2e', fontSize: '0.6rem' }}>This week</span>
        </div>
      </div>
    )
  }

  return (
    <div style={{ padding: 32 }}>
      <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.5rem', marginBottom: 6 }}>Analytics</h1>
      <p style={{ color: '#8b6e58', fontSize: '0.88rem', marginBottom: 28 }}>Platform growth over the last 8 weeks.</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16, marginBottom: 28 }}>
        {card('Total Users', totalUsers, userWeeks, '#6b1a32')}
        {card('Deals Posted', totalDeals, dealWeeks, '#3d4e2a', `${approvedDeals} approved · ${pendingDeals} pending`)}
        {card('Enrolled Stores', totalStores, storeWeeks, '#1e3a8a')}
        {card('Weekly Flyers', totalFlyers, Array(WEEKS).fill(0), '#7a5c00')}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Top stores */}
        <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 20 }}>
          <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.95rem', marginBottom: 16 }}>Top Stores by Deal Count</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {topStores.map(([name, count]) => {
              const pct = Math.round((count / (totalDeals || 1)) * 100)
              return (
                <div key={name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ color: '#f0e6d6', fontSize: '0.8rem', fontWeight: 600 }}>{name}</span>
                    <span style={{ color: '#8b6e58', fontSize: '0.78rem' }}>{count} deals</span>
                  </div>
                  <div style={{ height: 4, background: '#3d1a28', borderRadius: 9999 }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: '#6b1a32', borderRadius: 9999 }} />
                  </div>
                </div>
              )
            })}
            {topStores.length === 0 && <p style={{ color: '#5c3d2e', fontSize: '0.82rem' }}>No deals yet.</p>}
          </div>
        </div>

        {/* Deal status breakdown */}
        <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 20 }}>
          <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.95rem', marginBottom: 16 }}>Deal Status Breakdown</h2>
          {[
            { label: 'Approved', count: approvedDeals, color: '#4ade80', bg: 'rgba(61,78,42,0.4)' },
            { label: 'Pending review', count: pendingDeals, color: '#fbbf24', bg: 'rgba(100,80,40,0.4)' },
            { label: 'Expired', count: totalDeals - approvedDeals - pendingDeals, color: '#f87171', bg: 'rgba(107,26,50,0.4)' },
          ].map(s => (
            <div key={s.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #3d1a28' }}>
              <span style={{ color: '#8b6e58', fontSize: '0.82rem' }}>{s.label}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ height: 6, width: 60, background: '#3d1a28', borderRadius: 9999 }}>
                  <div style={{ height: '100%', width: `${Math.round((s.count / (totalDeals || 1)) * 100)}%`, background: s.color, borderRadius: 9999 }} />
                </div>
                <span style={{ color: s.color, fontWeight: 700, fontSize: '0.85rem', minWidth: 28, textAlign: 'right' }}>{s.count}</span>
              </div>
            </div>
          ))}

          <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #3d1a28' }}>
            <p style={{ color: '#8b6e58', fontSize: '0.75rem', marginBottom: 8 }}>Recent stores (newest first)</p>
            {stores?.slice(0, 4).map(s => (
              <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ color: '#f0e6d6', fontSize: '0.78rem' }}>{s.name}</span>
                <span style={{ fontSize: 9, padding: '2px 7px', borderRadius: 9999, fontWeight: 700, background: s.verified ? 'rgba(61,78,42,0.4)' : 'rgba(100,80,40,0.4)', color: s.verified ? '#4ade80' : '#fbbf24' }}>{s.verified ? 'Verified' : 'Pending'}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
