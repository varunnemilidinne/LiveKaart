'use client'
import { useEffect, useState } from 'react'
import DashboardClient from './DashboardClient'

type Overview = {
  storeCount: number; dealCount: number; userCount: number
  recentDeals: React.ComponentProps<typeof DashboardClient>['initialDeals']
  recentStores: React.ComponentProps<typeof DashboardClient>['initialStores']
}

// The numbers load after sign-in from /api/admin/overview, which checks the admin token on the server.
// Nothing here reads the database while the site is built, so no admin data lands in a public file.
export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch('/api/admin/overview', { headers: { Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` } })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setData)
      .catch(() => setFailed(true))
  }, [])
  if (!data) {
    return (
      <div style={{ padding: 32 }}>
        <p style={{ color: '#8b6e58', fontSize: '0.88rem' }}>{failed ? 'Could not load the dashboard. Sign in again.' : 'Loading...'}</p>
      </div>
    )
  }
  const { storeCount, dealCount, userCount, recentDeals, recentStores } = data

  const stats = [
    { label: 'Stores', value: storeCount ?? 0, color: '#6b1a32', icon: 'M2 7h20M5 7V5a1 1 0 011-1h12a1 1 0 011 1v2M3 7l2 13h14l2-13' },
    { label: 'Deals', value: dealCount ?? 0, color: '#3d4e2a', icon: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7' },
    { label: 'Users', value: userCount ?? 0, color: '#1e3a8a', icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8z' },
  ]

  return (
    <div style={{ padding: 32 }}>
      <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.5rem', marginBottom: 6 }}>Dashboard</h1>
      <p style={{ color: '#8b6e58', fontSize: '0.88rem', marginBottom: 32 }}>Welcome back. Here's what's happening on LiveKaart.</p>

      {/* Stat cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 36 }}>
        {stats.map(s => (
          <div key={s.label} style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#8b6e58', fontSize: '0.82rem', fontWeight: 600 }}>{s.label}</span>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: `${s.color}33`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="16" height="16" fill="none" stroke={s.color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d={s.icon}/></svg>
              </div>
            </div>
            <div style={{ color: '#f0e6d6', fontWeight: 800, fontSize: '2rem' }}>{s.value}</div>
          </div>
        ))}
      </div>

      <DashboardClient
        initialDeals={recentDeals ?? []}
        initialStores={recentStores ?? []}
      />
    </div>
  )
}
