'use client'
import { useState } from 'react'

export default function AdminBroadcast() {
  const [subject, setSubject]   = useState('')
  const [message, setMessage]   = useState('')
  const [target,  setTarget]    = useState<'all' | 'owners' | 'shoppers'>('owners')
  const [sending, setSending]   = useState(false)
  const [result,  setResult]    = useState<{ ok: boolean; msg: string } | null>(null)

  const send = async () => {
    if (!subject.trim() || !message.trim()) return
    setSending(true); setResult(null)
    try {
      const res = await fetch('/api/admin/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: subject.trim(), message: message.trim(), target }),
      })
      const d = await res.json()
      setResult(res.ok ? { ok: true, msg: `Sent to ${d.count} recipients.` } : { ok: false, msg: d.error ?? 'Failed to send.' })
    } catch {
      setResult({ ok: false, msg: 'Network error. Please try again.' })
    } finally { setSending(false) }
  }

  const inp: React.CSSProperties = { width: '100%', padding: '10px 14px', borderRadius: 10, border: '1px solid #3d1a28', background: '#0f0509', color: '#f0e6d6', fontSize: '0.88rem', fontFamily: 'inherit', boxSizing: 'border-box' }
  const label: React.CSSProperties = { color: '#8b6e58', fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.05em', marginBottom: 6, display: 'block' }

  return (
    <div style={{ padding: 32, maxWidth: 680 }}>
      <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.5rem', marginBottom: 6 }}>Broadcast</h1>
      <p style={{ color: '#8b6e58', fontSize: '0.88rem', marginBottom: 28 }}>Send an announcement to users on the platform.</p>

      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>

        <div>
          <label style={label}>AUDIENCE</label>
          <div style={{ display: 'flex', gap: 8 }}>
            {(['owners', 'shoppers', 'all'] as const).map(t => (
              <button key={t} onClick={() => setTarget(t)}
                style={{ padding: '8px 16px', borderRadius: 9999, border: '1.5px solid', borderColor: target === t ? '#6b1a32' : '#3d1a28', background: target === t ? '#6b1a32' : 'transparent', color: target === t ? '#f0e6d6' : '#8b6e58', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', textTransform: 'capitalize' }}>
                {t === 'owners' ? 'Store Owners' : t === 'shoppers' ? 'Shoppers' : 'Everyone'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label style={label}>SUBJECT</label>
          <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. New feature: Deal scheduling is live!" style={inp} />
        </div>

        <div>
          <label style={label}>MESSAGE</label>
          <textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Write your announcement here..." rows={6}
            style={{ ...inp, resize: 'vertical', lineHeight: 1.6 }} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <p style={{ color: '#5c3d2e', fontSize: '0.78rem' }}>
            Emails are sent via Supabase to all users with the selected role.
          </p>
          <button onClick={send} disabled={sending || !subject.trim() || !message.trim()}
            style={{ padding: '10px 24px', borderRadius: 9999, border: 'none', background: sending ? '#3d1a28' : '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: '0.85rem', cursor: sending ? 'not-allowed' : 'pointer' }}>
            {sending ? 'Sending...' : 'Send broadcast'}
          </button>
        </div>

        {result && (
          <div style={{ padding: '10px 14px', borderRadius: 10, background: result.ok ? 'rgba(61,78,42,0.3)' : 'rgba(107,26,50,0.3)', border: `1px solid ${result.ok ? '#3d4e2a' : '#6b1a32'}` }}>
            <p style={{ color: result.ok ? '#4ade80' : '#fca5a5', fontSize: '0.82rem', fontWeight: 600 }}>{result.msg}</p>
          </div>
        )}
      </div>
    </div>
  )
}
