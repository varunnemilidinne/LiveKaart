'use client'
import React, { useState, useEffect } from 'react'

type Request = {
  id: string; store_name: string; owner_name: string; email: string
  phone: string | null; address: string | null; city: string | null
  state: string | null; store_type: string | null; description: string | null
  status: 'pending' | 'approved' | 'rejected'; admin_notes: string | null
  created_at: string; reviewed_at: string | null
}

const STORE_TYPE_META: Record<string, { label: string; color: string }> = {
  grocery:      { label: 'Grocery Store',       color: '#6b1a32' },
  restaurant:   { label: 'Restaurant',          color: '#ea580c' },
  events:       { label: 'Events',              color: '#7c3aed' },
  bakery:       { label: 'Bakery / Sweets',     color: '#d97706' },
  halal_butcher:{ label: 'Halal Butcher',       color: '#dc2626' },
  home_based:   { label: 'Home-based',          color: '#0891b2' },
  mobile:       { label: 'Mobile / Pop-up',     color: '#059669' },
  online:       { label: 'Online Only',         color: '#6366f1' },
  other:        { label: 'Other',               color: '#8b6e58' },
}

const F: React.CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const inp: React.CSSProperties = {
  width: '100%', padding: '10px 12px', background: '#0f0609',
  border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6',
  fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box',
}

export default function AdminRequests() {
  const [requests, setRequests]   = useState<Request[]>([])
  const [filter, setFilter]       = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending')
  const [selected, setSelected]   = useState<Request | null>(null)
  const [notes, setNotes]         = useState('')
  const [acting, setActing]       = useState(false)
  const [msg, setMsg]             = useState('')

  const authH = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    const url = filter === 'all' ? '/api/admin/store-requests' : `/api/admin/store-requests?status=${filter}`
    const res = await fetch(url, { headers: authH() })
    if (res.ok) setRequests(await res.json())
  }

  useEffect(() => { load() }, [filter])

  const act = async (id: string, action: 'approve' | 'reject') => {
    setActing(true); setMsg('')
    const res = await fetch(`/api/admin/store-requests/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authH() },
      body: JSON.stringify({ action, admin_notes: notes }),
    })
    const data = await res.json()
    setActing(false)
    if (res.ok) {
      setMsg(action === 'approve'
        ? `Approved. Invite email sent to ${selected?.email}.`
        : 'Request rejected.')
      setTimeout(() => { setSelected(null); setNotes(''); setMsg(''); load() }, 1800)
    } else {
      setMsg(data.error || 'Action failed')
    }
  }

  const visible = requests

  const statusBadge = (s: string) => {
    const map: Record<string, { bg: string; color: string }> = {
      pending:  { bg: 'rgba(251,191,36,0.15)',  color: '#fbbf24' },
      approved: { bg: 'rgba(74,222,128,0.12)',  color: '#4ade80' },
      rejected: { bg: 'rgba(248,113,113,0.12)', color: '#f87171' },
    }
    const st = map[s] || map.pending
    return (
      <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700, background: st.bg, color: st.color }}>
        {s.charAt(0).toUpperCase() + s.slice(1)}
      </span>
    )
  }

  return (
    <div style={{ padding: 32, ...F }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.4rem', marginBottom: 4 }}>Store Requests</h1>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>Businesses that applied to list on LiveKaart via /list-your-store</p>
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 10, padding: 4, width: 'fit-content' }}>
        {(['pending', 'approved', 'rejected', 'all'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            style={{ padding: '7px 16px', borderRadius: 7, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem', textTransform: 'capitalize',
              background: filter === f ? '#6b1a32' : 'transparent',
              color:      filter === f ? '#f0e6d6' : '#8b6e58' }}>
            {f}
          </button>
        ))}
      </div>

      {/* Table */}
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, overflow: 'hidden' }}>
        {!visible.length ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: '#5c3d2e', fontSize: '0.88rem' }}>
            No {filter === 'all' ? '' : filter} requests yet.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #3d1a28' }}>
                {['Store', 'Type', 'Owner', 'Location', 'Date', 'Status', ''].map(h => (
                  <th key={h} style={{ padding: '11px 14px', textAlign: 'left', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r, i) => (
                <tr key={r.id} style={{ borderBottom: i < visible.length - 1 ? '1px solid #1f0a12' : 'none' }}>
                  <td style={{ padding: '12px 14px' }}>
                    <p style={{ color: '#f0e6d6', fontWeight: 600, fontSize: '0.88rem', margin: 0 }}>{r.store_name}</p>
                    {r.description && <p style={{ color: '#5c3d2e', fontSize: '0.72rem', margin: '2px 0 0', maxWidth: 200 }} title={r.description}>{r.description.slice(0, 60)}{r.description.length > 60 ? '…' : ''}</p>}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    {r.store_type ? (
                      <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700, whiteSpace: 'nowrap',
                        background: `${STORE_TYPE_META[r.store_type]?.color ?? '#6b1a32'}22`,
                        color: STORE_TYPE_META[r.store_type]?.color ?? '#c9a89a' }}>
                        {STORE_TYPE_META[r.store_type]?.label ?? r.store_type}
                      </span>
                    ) : <span style={{ color: '#3d1a28', fontSize: '0.78rem' }}>—</span>}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <p style={{ color: '#c9a89a', fontSize: '0.82rem', margin: 0 }}>{r.owner_name}</p>
                    <p style={{ color: '#8b6e58', fontSize: '0.72rem', margin: 0 }}>{r.email}</p>
                    {r.phone && <p style={{ color: '#5c3d2e', fontSize: '0.7rem', margin: 0 }}>{r.phone}</p>}
                  </td>
                  <td style={{ padding: '12px 14px', color: '#8b6e58', fontSize: '0.78rem' }}>
                    {[r.city, r.state].filter(Boolean).join(', ') || '—'}
                  </td>
                  <td style={{ padding: '12px 14px', color: '#5c3d2e', fontSize: '0.72rem' }}>
                    {new Date(r.created_at).toLocaleDateString()}
                  </td>
                  <td style={{ padding: '12px 14px' }}>{statusBadge(r.status)}</td>
                  <td style={{ padding: '12px 14px' }}>
                    {r.status === 'pending' && (
                      <button onClick={() => { setSelected(r); setNotes('') }}
                        style={{ padding: '5px 12px', background: 'rgba(107,26,50,0.2)', border: '1px solid #6b1a32', borderRadius: 7, color: '#f0e6d6', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
                        Review
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Review modal */}
      {selected && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
          onClick={() => !acting && setSelected(null)}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 32, width: '100%', maxWidth: 520 }} onClick={e => e.stopPropagation()}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.1rem', marginBottom: 20 }}>Review Application</h2>

            {/* Store details */}
            <div style={{ background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 12, padding: 16, marginBottom: 18 }}>
              <Row label="Store"       value={selected.store_name} />
              <Row label="Type"        value={selected.store_type ? (STORE_TYPE_META[selected.store_type]?.label ?? selected.store_type) : '—'} />
              <Row label="Owner"       value={selected.owner_name} />
              <Row label="Email"       value={selected.email} />
              {selected.phone   && <Row label="Phone"   value={selected.phone} />}
              {selected.address && <Row label="Address" value={selected.address} />}
              <Row label="Location"    value={[selected.city, selected.state].filter(Boolean).join(', ') || '—'} />
              {selected.description && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #3d1a28' }}>
                  <p style={{ color: '#5c3d2e', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>About</p>
                  <p style={{ color: '#8b6e58', fontSize: '0.82rem', lineHeight: 1.5, margin: 0 }}>{selected.description}</p>
                </div>
              )}
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.78rem', fontWeight: 600, marginBottom: 6 }}>Admin Notes (optional)</label>
              <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
                placeholder="Internal notes or reason for rejection..."
                style={{ ...inp, resize: 'none', fontSize: '0.82rem' }} />
            </div>

            {msg && (
              <div style={{ background: msg.includes('Approved') ? 'rgba(74,222,128,0.1)' : msg.includes('rejected') ? 'rgba(251,191,36,0.1)' : 'rgba(248,113,113,0.1)',
                border: `1px solid ${msg.includes('Approved') ? 'rgba(74,222,128,0.3)' : msg.includes('rejected') ? 'rgba(251,191,36,0.3)' : 'rgba(248,113,113,0.3)'}`,
                borderRadius: 8, padding: '10px 14px', color: msg.includes('Approved') ? '#4ade80' : msg.includes('rejected') ? '#fbbf24' : '#f87171',
                fontSize: '0.82rem', fontWeight: 600, marginBottom: 14 }}>
                {msg}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setSelected(null)} disabled={acting}
                style={{ flex: 1, padding: 11, background: 'transparent', border: '1px solid #3d1a28', borderRadius: 9, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
                Cancel
              </button>
              <button onClick={() => act(selected.id, 'reject')} disabled={acting}
                style={{ flex: 1, padding: 11, background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 9, color: '#fca5a5', fontWeight: 700, cursor: acting ? 'not-allowed' : 'pointer', fontSize: '0.85rem' }}>
                {acting ? '...' : 'Reject'}
              </button>
              <button onClick={() => act(selected.id, 'approve')} disabled={acting}
                style={{ flex: 2, padding: 11, background: '#6b1a32', border: 'none', borderRadius: 9, color: '#f0e6d6', fontWeight: 700, cursor: acting ? 'not-allowed' : 'pointer', fontSize: '0.88rem', opacity: acting ? 0.7 : 1 }}>
                {acting ? 'Approving...' : 'Approve + Send Invite'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'flex-start' }}>
      <span style={{ color: '#5c3d2e', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', width: 64, flexShrink: 0, paddingTop: 1 }}>{label}</span>
      <span style={{ color: '#c9a89a', fontSize: '0.82rem' }}>{value}</span>
    </div>
  )
}
