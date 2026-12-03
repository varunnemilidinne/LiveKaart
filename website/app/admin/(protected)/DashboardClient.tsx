'use client'
import { useState } from 'react'

type Deal = {
  id: string; title: string; price: number | null
  status: string; created_at: string; store_name: string | null
}
type Store = {
  id: string; name: string; city: string | null
  verified: boolean; created_at: string
}

const authH = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('lk_admin_token') ?? '' : ''}`,
})

const STATUS_COLOR: Record<string, { bg: string; color: string }> = {
  approved: { bg: 'rgba(74,222,128,0.12)',  color: '#4ade80' },
  pending:  { bg: 'rgba(251,191,36,0.15)',  color: '#fbbf24' },
  rejected: { bg: 'rgba(248,113,113,0.12)', color: '#f87171' },
}

function Badge({ text, style }: { text: string; style?: React.CSSProperties }) {
  return (
    <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 9999, fontWeight: 700, ...style }}>
      {text}
    </span>
  )
}

/* ── Store Modal ── */
function StoreModal({ store, onClose, onSaved, onDeleted }: {
  store: Store; onClose: () => void
  onSaved: (s: Store) => void; onDeleted: (id: string) => void
}) {
  const [editing, setEditing]       = useState(false)
  const [name, setName]             = useState(store.name)
  const [city, setCity]             = useState(store.city ?? '')
  const [verified, setVerified]     = useState(store.verified)
  const [saving, setSaving]         = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [err, setErr]               = useState('')

  const save = async () => {
    setSaving(true); setErr('')
    const res = await fetch(`/api/admin/stores/${store.id}`, {
      method: 'PUT', headers: authH(),
      body: JSON.stringify({ name: name.trim(), city: city.trim() || null, verified }),
    })
    if (res.ok) {
      const updated = await res.json()
      onSaved({ ...store, name: updated.name, city: updated.city, verified: updated.verified })
      setEditing(false)
    } else {
      const d = await res.json(); setErr(d.error || 'Save failed')
    }
    setSaving(false)
  }

  const del = async () => {
    setSaving(true)
    const res = await fetch(`/api/admin/stores/${store.id}`, { method: 'DELETE', headers: authH() })
    if (res.ok) onDeleted(store.id)
    else { const d = await res.json(); setErr(d.error || 'Delete failed'); setSaving(false) }
  }

  const inp: React.CSSProperties = {
    width: '100%', padding: '10px 12px', background: '#0f0609',
    border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6',
    fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box',
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={() => !saving && !confirming && onClose()}>
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 28, width: '100%', maxWidth: 480 }}
        onClick={e => e.stopPropagation()}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.05rem', margin: 0 }}>Store Details</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#5c3d2e', cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: 4 }}>✕</button>
        </div>

        {editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ display: 'block', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Store Name</label>
              <input value={name} onChange={e => setName(e.target.value)} style={inp} />
            </div>
            <div>
              <label style={{ display: 'block', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>City</label>
              <input value={city} onChange={e => setCity(e.target.value)} style={inp} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button type="button" onClick={() => setVerified(v => !v)}
                style={{ width: 42, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', background: verified ? '#4ade80' : '#3d1a28', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                <span style={{ position: 'absolute', top: 3, left: verified ? 20 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
              </button>
              <span style={{ color: '#c9a89a', fontSize: '0.85rem' }}>{verified ? 'Verified' : 'Unverified'}</span>
            </div>
            {err && <p style={{ color: '#f87171', fontSize: '0.8rem' }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button onClick={() => setEditing(false)} disabled={saving}
                style={{ flex: 1, padding: '10px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 9, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
                Cancel
              </button>
              <button onClick={save} disabled={saving}
                style={{ flex: 2, padding: '10px', background: '#6b1a32', border: 'none', borderRadius: 9, color: '#f0e6d6', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.85rem', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        ) : confirming ? (
          <div style={{ textAlign: 'center' }}>
            <div style={{ background: 'rgba(220,38,38,0.1)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 12, padding: '20px 24px', marginBottom: 20 }}>
              <p style={{ color: '#fca5a5', fontWeight: 700, marginBottom: 6 }}>Delete "{store.name}"?</p>
              <p style={{ color: '#8b6e58', fontSize: '0.82rem' }}>This will permanently remove the store and all associated data.</p>
            </div>
            {err && <p style={{ color: '#f87171', fontSize: '0.8rem', marginBottom: 12 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setConfirming(false)} disabled={saving}
                style={{ flex: 1, padding: '10px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 9, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
                Keep Store
              </button>
              <button onClick={del} disabled={saving}
                style={{ flex: 1, padding: '10px', background: 'rgba(220,38,38,0.2)', border: '1px solid rgba(220,38,38,0.4)', borderRadius: 9, color: '#fca5a5', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.85rem' }}>
                {saving ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 12, padding: 16, marginBottom: 20 }}>
              <p style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.1rem', marginBottom: 4 }}>{store.name}</p>
              <p style={{ color: '#8b6e58', fontSize: '0.85rem', marginBottom: 10 }}>{store.city ?? '—'}</p>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Badge text={store.verified ? 'Verified' : 'Unverified'}
                  style={{ background: store.verified ? 'rgba(74,222,128,0.12)' : 'rgba(100,80,40,0.3)', color: store.verified ? '#4ade80' : '#fbbf24' }} />
                <span style={{ color: '#5c3d2e', fontSize: '0.72rem' }}>
                  Added {new Date(store.created_at).toLocaleDateString()}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setConfirming(true)}
                style={{ flex: 1, padding: '10px', background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 9, color: '#fca5a5', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem' }}>
                Delete
              </button>
              <button onClick={() => setEditing(true)}
                style={{ flex: 2, padding: '10px', background: '#6b1a32', border: 'none', borderRadius: 9, color: '#f0e6d6', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem' }}>
                Edit Store
              </button>
            </div>
            <a href="/admin/stores" style={{ display: 'block', textAlign: 'center', marginTop: 12, color: '#5c3d2e', fontSize: '0.78rem', textDecoration: 'none' }}>
              View all stores →
            </a>
          </>
        )}
      </div>
    </div>
  )
}

/* ── Deal Modal ── */
function DealModal({ deal, onClose, onSaved, onDeleted }: {
  deal: Deal; onClose: () => void
  onSaved: (d: Deal) => void; onDeleted: (id: string) => void
}) {
  const [editing, setEditing]       = useState(false)
  const [title, setTitle]           = useState(deal.title)
  const [price, setPrice]           = useState(deal.price != null ? String(deal.price) : '')
  const [status, setStatus]         = useState(deal.status)
  const [saving, setSaving]         = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [err, setErr]               = useState('')

  const save = async () => {
    setSaving(true); setErr('')
    const body: Record<string, unknown> = { title: title.trim(), status }
    if (price.trim()) body.price = parseFloat(price)
    const res = await fetch(`/api/admin/deals/${deal.id}`, {
      method: 'PUT', headers: authH(), body: JSON.stringify(body),
    })
    if (res.ok) {
      const updated = await res.json()
      onSaved({ ...deal, title: updated.title, price: updated.price, status: updated.status })
      setEditing(false)
    } else {
      const d = await res.json(); setErr(d.error || 'Save failed')
    }
    setSaving(false)
  }

  const del = async () => {
    setSaving(true)
    const res = await fetch(`/api/admin/deals/${deal.id}`, { method: 'DELETE', headers: authH() })
    if (res.ok) onDeleted(deal.id)
    else { const d = await res.json(); setErr(d.error || 'Delete failed'); setSaving(false) }
  }

  const quickStatus = async (s: string) => {
    setSaving(true); setErr('')
    const res = await fetch(`/api/admin/deals/${deal.id}`, {
      method: 'PUT', headers: authH(), body: JSON.stringify({ status: s }),
    })
    if (res.ok) {
      const updated = await res.json()
      setStatus(updated.status)
      onSaved({ ...deal, status: updated.status })
    } else { const d = await res.json(); setErr(d.error || 'Failed') }
    setSaving(false)
  }

  const inp: React.CSSProperties = {
    width: '100%', padding: '10px 12px', background: '#0f0609',
    border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6',
    fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box',
  }

  const sc = STATUS_COLOR[status] ?? STATUS_COLOR.pending

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={() => !saving && !confirming && onClose()}>
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 28, width: '100%', maxWidth: 480 }}
        onClick={e => e.stopPropagation()}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.05rem', margin: 0 }}>Deal Details</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#5c3d2e', cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: 4 }}>✕</button>
        </div>

        {editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ display: 'block', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Title</label>
              <input value={title} onChange={e => setTitle(e.target.value)} style={inp} />
            </div>
            <div>
              <label style={{ display: 'block', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Price ($)</label>
              <input type="number" step="0.01" value={price} onChange={e => setPrice(e.target.value)} style={inp} placeholder="0.00" />
            </div>
            <div>
              <label style={{ display: 'block', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Status</label>
              <select value={status} onChange={e => setStatus(e.target.value)}
                style={{ ...inp, cursor: 'pointer', color: '#f0e6d6' }}>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
            {err && <p style={{ color: '#f87171', fontSize: '0.8rem' }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button onClick={() => setEditing(false)} disabled={saving}
                style={{ flex: 1, padding: '10px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 9, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
                Cancel
              </button>
              <button onClick={save} disabled={saving}
                style={{ flex: 2, padding: '10px', background: '#3d4e2a', border: 'none', borderRadius: 9, color: '#f0e6d6', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.85rem', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        ) : confirming ? (
          <div style={{ textAlign: 'center' }}>
            <div style={{ background: 'rgba(220,38,38,0.1)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 12, padding: '20px 24px', marginBottom: 20 }}>
              <p style={{ color: '#fca5a5', fontWeight: 700, marginBottom: 6 }}>Delete this deal?</p>
              <p style={{ color: '#8b6e58', fontSize: '0.82rem' }}>{deal.title}</p>
            </div>
            {err && <p style={{ color: '#f87171', fontSize: '0.8rem', marginBottom: 12 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setConfirming(false)} disabled={saving}
                style={{ flex: 1, padding: '10px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 9, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
                Keep Deal
              </button>
              <button onClick={del} disabled={saving}
                style={{ flex: 1, padding: '10px', background: 'rgba(220,38,38,0.2)', border: '1px solid rgba(220,38,38,0.4)', borderRadius: 9, color: '#fca5a5', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.85rem' }}>
                {saving ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 12, padding: 16, marginBottom: 20 }}>
              <p style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1rem', marginBottom: 4 }}>{deal.title}</p>
              {deal.store_name && <p style={{ color: '#8b6e58', fontSize: '0.82rem', marginBottom: 10 }}>{deal.store_name}</p>}
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ color: '#f0e6d6', fontWeight: 800, fontSize: '1.3rem' }}>
                  {deal.price != null ? `$${deal.price}` : '—'}
                </span>
                <Badge text={status.charAt(0).toUpperCase() + status.slice(1)} style={{ background: sc.bg, color: sc.color }} />
              </div>
              <p style={{ color: '#5c3d2e', fontSize: '0.72rem', marginTop: 8 }}>
                Added {new Date(deal.created_at).toLocaleDateString()}
              </p>
            </div>

            {/* Quick status actions */}
            {status === 'pending' && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button onClick={() => quickStatus('approved')} disabled={saving}
                  style={{ flex: 1, padding: '9px', background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.3)', borderRadius: 9, color: '#4ade80', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.82rem' }}>
                  Approve
                </button>
                <button onClick={() => quickStatus('rejected')} disabled={saving}
                  style={{ flex: 1, padding: '9px', background: 'rgba(251,191,36,0.1)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: 9, color: '#fbbf24', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.82rem' }}>
                  Reject
                </button>
              </div>
            )}
            {status !== 'pending' && (
              <div style={{ marginBottom: 12 }}>
                <button onClick={() => quickStatus('pending')} disabled={saving}
                  style={{ width: '100%', padding: '9px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 9, color: '#8b6e58', fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.82rem' }}>
                  Reset to Pending
                </button>
              </div>
            )}

            {err && <p style={{ color: '#f87171', fontSize: '0.8rem', marginBottom: 8 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setConfirming(true)}
                style={{ flex: 1, padding: '10px', background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 9, color: '#fca5a5', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem' }}>
                Delete
              </button>
              <button onClick={() => setEditing(true)}
                style={{ flex: 2, padding: '10px', background: '#3d4e2a', border: 'none', borderRadius: 9, color: '#f0e6d6', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem' }}>
                Edit Deal
              </button>
            </div>
            <a href="/admin/deals" style={{ display: 'block', textAlign: 'center', marginTop: 12, color: '#5c3d2e', fontSize: '0.78rem', textDecoration: 'none' }}>
              View all deals →
            </a>
          </>
        )}
      </div>
    </div>
  )
}

/* ── Main export ── */
export default function DashboardClient({
  initialDeals, initialStores,
}: {
  initialDeals: Deal[]; initialStores: Store[]
}) {
  const [deals,  setDeals]  = useState(initialDeals)
  const [stores, setStores] = useState(initialStores)
  const [openDeal,  setOpenDeal]  = useState<Deal  | null>(null)
  const [openStore, setOpenStore] = useState<Store | null>(null)

  const rowStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 0', borderBottom: '1px solid #3d1a28', cursor: 'pointer',
    transition: 'background 0.1s', borderRadius: 6,
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
      {/* Recent Deals */}
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.95rem' }}>Recent Deals</h2>
          <a href="/admin/deals" style={{ color: '#6b1a32', fontSize: '0.78rem', fontWeight: 600, textDecoration: 'none' }}>View all →</a>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {deals.map(d => {
            const sc = STATUS_COLOR[d.status] ?? STATUS_COLOR.pending
            return (
              <div key={d.id} style={rowStyle}
                onClick={() => setOpenDeal(d)}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(107,26,50,0.08)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                <div>
                  <p style={{ color: '#f0e6d6', fontSize: '0.82rem', fontWeight: 600, margin: 0 }}>{d.title}</p>
                  <p style={{ color: '#8b6e58', fontSize: '0.72rem', margin: '1px 0 0' }}>{d.store_name}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p style={{ color: '#f0e6d6', fontSize: '0.85rem', fontWeight: 700, margin: 0 }}>
                    {d.price != null ? `$${d.price}` : '—'}
                  </p>
                  <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 9999, fontWeight: 700, background: sc.bg, color: sc.color }}>
                    {d.status}
                  </span>
                </div>
              </div>
            )
          })}
          {!deals.length && (
            <p style={{ color: '#5c3d2e', fontSize: '0.82rem' }}>No deals yet. Add your first deal →</p>
          )}
        </div>
      </div>

      {/* Recent Stores */}
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.95rem' }}>Recent Stores</h2>
          <a href="/admin/stores" style={{ color: '#6b1a32', fontSize: '0.78rem', fontWeight: 600, textDecoration: 'none' }}>View all →</a>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {stores.map(s => (
            <div key={s.id} style={rowStyle}
              onClick={() => setOpenStore(s)}
              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(107,26,50,0.08)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
              <div>
                <p style={{ color: '#f0e6d6', fontSize: '0.82rem', fontWeight: 600, margin: 0 }}>{s.name}</p>
                <p style={{ color: '#8b6e58', fontSize: '0.72rem', margin: '1px 0 0' }}>{s.city}</p>
              </div>
              <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 9999, fontWeight: 700,
                background: s.verified ? 'rgba(61,78,42,0.4)' : 'rgba(100,80,40,0.4)',
                color: s.verified ? '#4ade80' : '#fbbf24' }}>
                {s.verified ? 'Verified' : 'Pending'}
              </span>
            </div>
          ))}
          {!stores.length && (
            <p style={{ color: '#5c3d2e', fontSize: '0.82rem' }}>No stores yet. Add your first store →</p>
          )}
        </div>
      </div>

      {openStore && (
        <StoreModal
          store={openStore}
          onClose={() => setOpenStore(null)}
          onSaved={updated => { setStores(ss => ss.map(s => s.id === updated.id ? updated : s)); setOpenStore(updated) }}
          onDeleted={id => { setStores(ss => ss.filter(s => s.id !== id)); setOpenStore(null) }}
        />
      )}
      {openDeal && (
        <DealModal
          deal={openDeal}
          onClose={() => setOpenDeal(null)}
          onSaved={updated => { setDeals(ds => ds.map(d => d.id === updated.id ? updated : d)); setOpenDeal(updated) }}
          onDeleted={id => { setDeals(ds => ds.filter(d => d.id !== id)); setOpenDeal(null) }}
        />
      )}
    </div>
  )
}
