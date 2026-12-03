'use client'
import React, { useState, useEffect } from 'react'

type ErrorLog = {
  id: string; source: string; level: string; message: string
  traceback: string | null; context: Record<string, unknown> | null
  emailed: boolean; created_at: string
}

const F: React.CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

export default function AdminErrors() {
  const [errors, setErrors]     = useState<ErrorLog[]>([])
  const [filter, setFilter]     = useState<'24h' | 'all'>('24h')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [loading, setLoading]   = useState(true)
  const [msg, setMsg]           = useState('')

  const authH = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    setLoading(true)
    const url = filter === '24h' ? '/api/admin/errors?hours=24' : '/api/admin/errors'
    const res = await fetch(url, { headers: authH() })
    if (res.ok) setErrors(await res.json())
    setLoading(false)
  }

  useEffect(() => { load() }, [filter])

  const clearAll = async () => {
    if (!confirm('Delete all captured errors? This cannot be undone.')) return
    const res = await fetch('/api/admin/errors', { method: 'DELETE', headers: authH() })
    if (res.ok) { setMsg('All errors cleared.'); load() }
  }

  const fmtTime = (iso: string) => new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })

  return (
    <div style={{ ...F, padding: '32px 40px', maxWidth: 1100 }}>
      <h1 style={{ fontSize: '1.9rem', fontWeight: 800, color: '#f0e6d6', margin: '0 0 6px' }}>Backend Errors</h1>
      <p style={{ color: '#8b6e58', fontSize: '0.9rem', margin: '0 0 24px' }}>
        Every exception captured on api.livekaart.com. Email alerts go out at most once per hour.
      </p>

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, alignItems: 'center' }}>
        {(['24h', 'all'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            style={{ padding: '9px 20px', borderRadius: 10, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem',
              background: filter === f ? '#6b1a32' : 'rgba(255,255,255,0.06)', color: filter === f ? '#f0e6d6' : '#8b6e58' }}>
            {f === '24h' ? 'Last 24h' : 'All'}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <button onClick={load}
          style={{ padding: '9px 20px', borderRadius: 10, border: '1.5px solid #3d1a28', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem', background: 'transparent', color: '#8b6e58' }}>
          Refresh
        </button>
        {errors.length > 0 && (
          <button onClick={clearAll}
            style={{ padding: '9px 20px', borderRadius: 10, border: '1.5px solid #3d1a28', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem', background: 'transparent', color: '#dc8ea0' }}>
            Clear all
          </button>
        )}
      </div>

      {msg && <p style={{ color: '#4ade80', fontSize: '0.85rem', marginBottom: 14 }}>{msg}</p>}

      {loading ? (
        <p style={{ color: '#8b6e58', padding: 40, textAlign: 'center' }}>Loading...</p>
      ) : errors.length === 0 ? (
        <div style={{ border: '1.5px solid #3d1a28', borderRadius: 14, padding: 60, textAlign: 'center' }}>
          <p style={{ color: '#4ade80', fontWeight: 700, fontSize: '1.05rem', margin: '0 0 6px' }}>No errors captured</p>
          <p style={{ color: '#8b6e58', fontSize: '0.85rem', margin: 0 }}>
            {filter === '24h' ? 'Nothing in the last 24 hours. The backend is healthy.' : 'The log is empty.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {errors.map(e => (
            <div key={e.id} style={{ border: '1.5px solid #3d1a28', borderRadius: 12, background: 'rgba(255,255,255,0.02)' }}>
              <button onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                style={{ display: 'flex', width: '100%', alignItems: 'baseline', gap: 14, padding: '14px 18px', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ color: '#8b6e58', fontSize: '0.78rem', whiteSpace: 'nowrap', ...F }}>{fmtTime(e.created_at)}</span>
                <span style={{ color: '#dc8ea0', fontWeight: 700, fontSize: '0.82rem', whiteSpace: 'nowrap', ...F }}>{e.source}</span>
                <span style={{ color: '#f0e6d6', fontSize: '0.86rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, ...F }}>{e.message}</span>
                {e.emailed && <span style={{ color: '#4ade80', fontSize: '0.7rem', whiteSpace: 'nowrap', ...F }}>emailed</span>}
                <span style={{ color: '#8b6e58', fontSize: '0.8rem' }}>{expanded === e.id ? '▲' : '▼'}</span>
              </button>
              {expanded === e.id && (
                <div style={{ padding: '0 18px 16px' }}>
                  {e.context && (
                    <pre style={{ background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 8, padding: 12, color: '#c9a86a', fontSize: '0.75rem', overflowX: 'auto', margin: '0 0 10px' }}>
                      {JSON.stringify(e.context, null, 2)}
                    </pre>
                  )}
                  <pre style={{ background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 8, padding: 12, color: '#e8b4c0', fontSize: '0.75rem', overflowX: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
                    {e.traceback || e.message}
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
