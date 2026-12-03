'use client'
import React, { useState, useEffect } from 'react'

type DeletionReq = {
  id: string
  name: string
  city: string | null
  address: string | null
  phone: string | null
  deletion_reason: string | null
  deletion_requested_at: string | null
  verified: boolean
}

const F: React.CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

export default function AdminDeletions() {
  const [rows, setRows] = useState<DeletionReq[]>([])
  const [acting, setActing] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  const authH = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    const res = await fetch('/api/admin/deletion-requests', { headers: authH() })
    if (res.ok) setRows(await res.json())
  }
  useEffect(() => { load() }, [])

  const act = async (id: string, action: 'delete' | 'dismiss') => {
    if (action === 'delete' && !confirm('Permanently delete this store and its deals/products? This cannot be undone.')) return
    setActing(id); setMsg('')
    const res = await fetch(`/api/admin/deletion-requests/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authH() },
      body: JSON.stringify({ action }),
    })
    const data = await res.json()
    setActing(null)
    if (res.ok) { setMsg(action === 'delete' ? 'Store deleted.' : 'Request dismissed.'); load() }
    else setMsg(data.error || 'Action failed')
  }

  return (
    <div style={{ ...F, padding: '28px 32px' }}>
      <h1 style={{ color: '#f0e6d6', fontSize: '1.5rem', fontWeight: 800, margin: 0 }}>Deletions</h1>
      <p style={{ color: '#8b6e58', fontSize: '0.85rem', marginTop: 6 }}>
        Stores whose owners requested removal from the LiveKaart app.
      </p>

      {msg && <div style={{ marginTop: 14, color: '#4ade80', fontSize: '0.85rem' }}>{msg}</div>}

      {rows.length === 0 ? (
        <div style={{ marginTop: 30, color: '#6b5344', fontSize: '0.9rem' }}>No deletion requests.</div>
      ) : (
        <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {rows.map((r) => (
            <div key={r.id} style={{ background: '#170a0f', border: '1px solid #3d1a28', borderRadius: 12, padding: '16px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1rem' }}>{r.name}</div>
                <div style={{ color: '#8b6e58', fontSize: '0.8rem', marginTop: 3 }}>
                  {[r.address, r.city].filter(Boolean).join(', ') || '—'}{r.phone ? ` · ${r.phone}` : ''}
                </div>
                {r.deletion_reason && (
                  <div style={{ color: '#d0a3b0', fontSize: '0.8rem', marginTop: 4 }}>Reason: {r.deletion_reason}</div>
                )}
                {r.deletion_requested_at && (
                  <div style={{ color: '#6b5344', fontSize: '0.72rem', marginTop: 3 }}>
                    Requested {new Date(r.deletion_requested_at).toLocaleString()}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button onClick={() => act(r.id, 'dismiss')} disabled={acting === r.id}
                  style={{ padding: '9px 14px', background: 'transparent', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#c9b8a8', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
                  Dismiss
                </button>
                <button onClick={() => act(r.id, 'delete')} disabled={acting === r.id}
                  style={{ padding: '9px 16px', background: '#7f1d1d', border: 'none', borderRadius: 9, color: '#fff', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', opacity: acting === r.id ? 0.6 : 1 }}>
                  {acting === r.id ? '…' : 'Delete store'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
