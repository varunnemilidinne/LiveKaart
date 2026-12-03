'use client'
import { useState, useEffect } from 'react'

type User = { id: string; email: string; name: string | null; role: string; created_at: string }

export default function AdminUsers() {
  const [users, setUsers] = useState<User[]>([])
  const [deleting, setDeleting] = useState<string | null>(null)

  const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    const res = await fetch('/api/admin/users', { headers: authHeader() })
    if (res.ok) setUsers(await res.json())
  }

  useEffect(() => { load() }, [])

  const del = async (u: User) => {
    if (!confirm(`Delete "${u.name || u.email}"? This cannot be undone.`)) return
    setDeleting(u.id)
    const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE', headers: authHeader() })
    setDeleting(null)
    if (res.ok) {
      setUsers(prev => prev.filter(x => x.id !== u.id))
    } else {
      const d = await res.json()
      alert(d.error || 'Delete failed')
    }
  }

  return (
    <div style={{ padding: 32, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.4rem', marginBottom: 4 }}>Users</h1>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>{users.length} registered users</p>
      </div>

      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #3d1a28' }}>
              {['Name', 'Email', 'Role', 'Joined', 'Actions'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', color: '#8b6e58', fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map((u, i) => (
              <tr key={u.id} style={{ borderBottom: i < (users.length - 1) ? '1px solid #3d1a28' : 'none' }}>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: u.role === 'owner' ? 'rgba(61,78,42,0.4)' : 'rgba(107,26,50,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: u.role === 'owner' ? '#4ade80' : '#f0e6d6', fontWeight: 700, fontSize: 13 }}>
                      {(u.name || u.email)[0].toUpperCase()}
                    </div>
                    <span style={{ color: '#f0e6d6', fontWeight: 600, fontSize: '0.88rem' }}>{u.name || '—'}</span>
                  </div>
                </td>
                <td style={{ padding: '12px 16px', color: '#c9a89a', fontSize: '0.82rem' }}>{u.email}</td>
                <td style={{ padding: '12px 16px' }}>
                  <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700,
                    background: u.role === 'owner' ? 'rgba(61,78,42,0.4)' : u.role === 'admin' ? 'rgba(107,26,50,0.4)' : 'rgba(30,58,138,0.3)',
                    color: u.role === 'owner' ? '#4ade80' : u.role === 'admin' ? '#f0e6d6' : '#93c5fd' }}>
                    {u.role}
                  </span>
                </td>
                <td style={{ padding: '12px 16px', color: '#8b6e58', fontSize: '0.78rem' }}>
                  {new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  {u.role !== 'admin' ? (
                    <button
                      onClick={() => del(u)}
                      disabled={deleting === u.id}
                      style={{ padding: '5px 12px', background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 7, color: '#fca5a5', fontSize: '0.75rem', fontWeight: 600, cursor: deleting === u.id ? 'not-allowed' : 'pointer', opacity: deleting === u.id ? 0.6 : 1 }}>
                      {deleting === u.id ? 'Deleting...' : 'Delete'}
                    </button>
                  ) : (
                    <span style={{ color: '#5c3d2e', fontSize: '0.75rem' }}>—</span>
                  )}
                </td>
              </tr>
            ))}
            {!users.length && (
              <tr><td colSpan={5} style={{ padding: 40, textAlign: 'center', color: '#5c3d2e', fontSize: '0.88rem' }}>No users yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
