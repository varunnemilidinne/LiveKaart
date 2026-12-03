'use client'
import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

type Store = {
  id: string; name: string; address: string | null; city: string | null
  latitude: number | null; longitude: number | null; verified: boolean
  logo_url?: string | null; phone?: string | null; website?: string | null
  store_type?: string | null; created_at: string
}

const STORE_TYPES = [
  // Grocery
  { value: 'grocery',       label: 'Grocery Store',          color: '#6b1a32' },
  // Food Factory
  { value: 'restaurant',    label: 'Restaurant',             color: '#ea580c' },
  { value: 'fast_food',     label: 'Fast Food',              color: '#f97316' },
  { value: 'cafe',          label: 'Cafe & Coffee',          color: '#92400e' },
  { value: 'desserts',      label: 'Desserts & Sweets',      color: '#db2777' },
  { value: 'bakery',        label: 'Bakery / Sweets',        color: '#d97706' },
  { value: 'halal_butcher', label: 'Halal Butcher',          color: '#dc2626' },
  { value: 'home_based',    label: 'Home Kitchen / Tiffin',  color: '#0891b2' },
  { value: 'catering',      label: 'Catering',               color: '#0369a1' },
  { value: 'food_truck',    label: 'Food Truck',             color: '#047857' },
  { value: 'mobile',        label: 'Mobile / Pop-up',        color: '#059669' },
  // Other
  { value: 'events',        label: 'Events',                 color: '#7c3aed' },
  { value: 'online',        label: 'Online Only',            color: '#6366f1' },
  { value: 'other',         label: 'Other',                  color: '#8b6e58' },
]

const emptyForm = {
  name: '', address: '', city: '', zip: '', latitude: '', longitude: '',
  logo_url: '', phone: '', website: '', store_type: '', verified: false,
  owner_email: '', owner_name: '',
}

const inp: React.CSSProperties = {
  width: '100%', padding: '10px 12px', background: '#0f0609',
  border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6',
  fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box',
}

export default function AdminStores() {
  const [stores, setStores]     = useState<Store[]>([])
  const [modal, setModal]       = useState(false)
  const [editing, setEditing]   = useState<Store | null>(null)
  const [form, setForm]         = useState({ ...emptyForm })
  const [loading, setLoading]   = useState(false)
  const [uploading, setUploading] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const [error, setError]       = useState('')
  const [success, setSuccess]   = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteMsg, setInviteMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    const res = await fetch('/api/admin/stores', { headers: authHeader() })
    if (res.ok) setStores(await res.json())
  }

  useEffect(() => { load() }, [])

  const openAdd = () => {
    setEditing(null); setForm({ ...emptyForm }); setError(''); setSuccess(''); setModal(true)
  }

  const openEdit = (s: Store) => {
    setEditing(s)
    const zipMatch = (s.address || '').match(/\b(\d{5})\b/)
    setForm({
      name: s.name, address: s.address || '', city: s.city || '',
      zip: zipMatch ? zipMatch[1] : '',
      latitude: s.latitude?.toString() || '', longitude: s.longitude?.toString() || '',
      logo_url: s.logo_url || '', phone: s.phone || '', website: s.website || '',
      store_type: s.store_type || '', verified: s.verified, owner_email: '', owner_name: '',
    })
    setError(''); setSuccess(''); setInviteEmail(''); setInviteMsg(''); setModal(true)
  }

  const sendInvite = async () => {
    if (!inviteEmail) return
    setInviting(true); setInviteMsg('')
    const res = await fetch('/api/admin/invite-owner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ email: inviteEmail, store_name: editing?.name }),
    })
    setInviting(false)
    if (res.ok) {
      setInviteMsg(`Invite sent to ${inviteEmail}. They'll get a link to set their password.`)
      setInviteEmail('')
    } else {
      const d = await res.json().catch(() => ({}))
      setInviteMsg(`Error: ${d.error || 'Failed to send invite'}`)
    }
  }

  const uploadLogo = async (file: File) => {
    setUploading(true)
    const fd = new FormData(); fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'logos')
    const token = localStorage.getItem('lk_admin_token') ?? ''
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    })
    setUploading(false)
    if (res.ok) { const { url } = await res.json(); setForm(f => ({ ...f, logo_url: url })) }
    else setError('Image upload failed')
  }

  const geocode = async () => {
    if (!form.address && !form.city) return setError('Enter an address or city first')
    setGeocoding(true); setError('')
    try {
      const q = encodeURIComponent([form.address, form.city, form.zip, 'USA'].filter(Boolean).join(', '))
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1`, {
        headers: { 'User-Agent': 'LiveKaart/1.0' }
      })
      const data = await res.json()
      if (data[0]) {
        setForm(f => ({ ...f, latitude: parseFloat(data[0].lat).toFixed(6), longitude: parseFloat(data[0].lon).toFixed(6) }))
      } else {
        setError('Could not geocode — try a more specific address')
      }
    } catch {
      setError('Geocoding failed')
    }
    setGeocoding(false)
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError(''); setSuccess('')
    const { owner_email, owner_name, zip, store_type, ...storeData } = form
    // Build full address with zip if not already included
    const fullAddress = storeData.address
      ? (zip && !storeData.address.includes(zip) ? `${storeData.address}, ${zip}` : storeData.address)
      : ''
    const payload = {
      ...storeData,
      address: fullAddress,
      latitude: storeData.latitude ? parseFloat(storeData.latitude) : null,
      longitude: storeData.longitude ? parseFloat(storeData.longitude) : null,
      store_type: store_type || null,
      ...(editing ? {} : { owner_email: owner_email || undefined, owner_name: owner_name || undefined }),
    }
    const res = await fetch(editing ? `/api/admin/stores/${editing.id}` : '/api/admin/stores', {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify(payload),
    })
    setLoading(false)
    if (res.ok) {
      if (!editing && owner_email) setSuccess(`Store added. Invite email sent to ${owner_email} if valid.`)
      else setSuccess(editing ? 'Store updated' : 'Store added')
      setTimeout(() => { setModal(false); load() }, 1200)
    } else {
      try { const d = await res.json(); setError(d.error || 'Save failed') }
      catch { setError(`Save failed (${res.status})`) }
    }
  }

  const del = async (id: string) => {
    if (!confirm('Delete this store and all its deals? This cannot be undone.')) return
    await fetch(`/api/admin/stores/${id}`, { method: 'DELETE', headers: authHeader() }); load()
  }

  const toggleVerified = async (s: Store) => {
    await fetch(`/api/admin/stores/${s.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ verified: !s.verified }),
    })
    load()
  }

  const router = useRouter()
  const F: React.CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

  return (
    <div style={{ padding: 32, ...F }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.4rem', marginBottom: 4 }}>Stores</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>{stores.length} store{stores.length !== 1 ? 's' : ''} in the directory</p>
        </div>
        <button onClick={openAdd} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 10, padding: '10px 20px', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>
          Add Store
        </button>
      </div>

      {/* Table */}
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #3d1a28' }}>
              {['Logo', 'Store', 'Type', 'City', 'Phone', 'Coords', 'Status', 'Actions'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', color: '#8b6e58', fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stores.map((s, i) => (
              <tr key={s.id} style={{ borderBottom: i < stores.length - 1 ? '1px solid #3d1a28' : 'none' }}>
                <td style={{ padding: '12px 16px' }}>
                  {s.logo_url
                    ? <img src={s.logo_url} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', border: '1px solid #3d1a28' }} />
                    : <div style={{ width: 36, height: 36, borderRadius: 8, background: '#6b1a3233', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b1a32', fontWeight: 700, fontSize: 14 }}>{s.name[0]}</div>}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <p style={{ color: '#f0e6d6', fontWeight: 600, fontSize: '0.88rem', margin: 0 }}>{s.name}</p>
                  {s.website && <a href={s.website.startsWith('http') ? s.website : `https://${s.website}`} target="_blank" rel="noreferrer" style={{ color: '#8b6e58', fontSize: '0.72rem' }}>{s.website.replace(/^https?:\/\//, '')}</a>}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  {s.store_type ? (
                    <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700, whiteSpace: 'nowrap',
                      background: `${STORE_TYPES.find(t => t.value === s.store_type)?.color ?? '#6b1a32'}22`,
                      color:       STORE_TYPES.find(t => t.value === s.store_type)?.color ?? '#c9a89a' }}>
                      {STORE_TYPES.find(t => t.value === s.store_type)?.label ?? s.store_type}
                    </span>
                  ) : <span style={{ color: '#3d1a28', fontSize: '0.78rem' }}>—</span>}
                </td>
                <td style={{ padding: '12px 16px', color: '#c9a89a', fontSize: '0.82rem' }}>{s.city || '—'}</td>
                <td style={{ padding: '12px 16px', color: '#8b6e58', fontSize: '0.78rem' }}>{s.phone || '—'}</td>
                <td style={{ padding: '12px 16px', color: '#8b6e58', fontSize: '0.72rem' }}>
                  {s.latitude ? `${s.latitude.toFixed(4)}, ${s.longitude?.toFixed(4)}` : <span style={{ color: '#5c3d2e' }}>Missing</span>}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <button onClick={() => toggleVerified(s)} style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700, border: 'none', cursor: 'pointer',
                    background: s.verified ? 'rgba(61,78,42,0.4)' : 'rgba(100,80,40,0.4)',
                    color: s.verified ? '#4ade80' : '#fbbf24' }}>
                    {s.verified ? '✓ Verified' : 'Pending'}
                  </button>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => router.push(`/admin/stores/${s.id}`)} style={{ padding: '5px 14px', background: '#6b1a32', border: 'none', borderRadius: 7, color: '#f0e6d6', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>Manage</button>
                    <button onClick={() => openEdit(s)} style={{ padding: '5px 12px', background: 'rgba(107,26,50,0.2)', border: '1px solid #6b1a32', borderRadius: 7, color: '#f0e6d6', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>Edit</button>
                    <button onClick={() => del(s.id)} style={{ padding: '5px 12px', background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 7, color: '#fca5a5', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
            {!stores.length && (
              <tr><td colSpan={7} style={{ padding: 40, textAlign: 'center', color: '#5c3d2e', fontSize: '0.88rem' }}>No stores yet. Click "Add Store" to get started.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {modal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={() => setModal(false)}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 32, width: '100%', maxWidth: 580, maxHeight: '92vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.15rem', marginBottom: 24 }}>
              {editing ? 'Edit Store' : 'Add New Store'}
            </h2>

            <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* Logo */}
              <div>
                <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>Store Logo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {form.logo_url
                    ? <img src={form.logo_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', border: '1px solid #3d1a28' }} />
                    : <div style={{ width: 56, height: 56, borderRadius: 10, background: '#0f0609', border: '1px dashed #3d1a28', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <svg width="20" height="20" fill="none" stroke="#5c3d2e" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      </div>}
                  <button type="button" onClick={() => fileRef.current?.click()}
                    style={{ padding: '8px 16px', background: 'rgba(107,26,50,0.2)', border: '1px solid #6b1a32', borderRadius: 8, color: '#f0e6d6', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
                    {uploading ? 'Uploading...' : 'Upload Logo'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) uploadLogo(e.target.files[0]) }} />
                </div>
              </div>

              {/* Store info */}
              <Field label="Store Name *" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="e.g. Patel Brothers" required />

              {/* Business type cards */}
              <div>
                <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 10 }}>Business Type</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
                  {STORE_TYPES.map(t => {
                    const sel = form.store_type === t.value
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, store_type: t.value }))}
                        style={{
                          padding: '9px 8px',
                          borderRadius: 8,
                          border: `1.5px solid ${sel ? t.color : '#3d1a28'}`,
                          background: sel ? `${t.color}20` : '#0f0609',
                          color: sel ? t.color : '#8b6e58',
                          fontWeight: 700,
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          textAlign: 'center',
                          transition: 'all 0.15s',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {t.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <Field label="Street Address" value={form.address} onChange={v => setForm(f => ({ ...f, address: v }))} placeholder="13503 Copper Bed Rd" />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <Field label="City" value={form.city} onChange={v => setForm(f => ({ ...f, city: v }))} placeholder="Herndon" />
                <Field label="Zip Code" value={form.zip} onChange={v => setForm(f => ({ ...f, zip: v }))} placeholder="20171" />
                <Field label="Phone" value={form.phone} onChange={v => setForm(f => ({ ...f, phone: v }))} placeholder="(703) 555-0100" />
              </div>

              <Field label="Website" value={form.website} onChange={v => setForm(f => ({ ...f, website: v }))} placeholder="https://patelbros.com" />

              {/* Coordinates */}
              <div>
                <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>Coordinates</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
                  <div>
                    <label style={{ display: 'block', color: '#8b6e58', fontSize: '0.72rem', marginBottom: 4 }}>Latitude</label>
                    <input type="text" value={form.latitude} onChange={e => setForm(f => ({ ...f, latitude: e.target.value }))} placeholder="38.9697" style={inp} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: '#8b6e58', fontSize: '0.72rem', marginBottom: 4 }}>Longitude</label>
                    <input type="text" value={form.longitude} onChange={e => setForm(f => ({ ...f, longitude: e.target.value }))} placeholder="-77.3897" style={inp} />
                  </div>
                  <button type="button" onClick={geocode} disabled={geocoding}
                    style={{ padding: '10px 14px', background: geocoding ? '#2a1018' : 'rgba(107,26,50,0.25)', border: '1px solid #6b1a32', borderRadius: 9, color: '#f0e6d6', fontSize: '0.78rem', fontWeight: 600, cursor: geocoding ? 'wait' : 'pointer', whiteSpace: 'nowrap' }}>
                    {geocoding ? 'Finding...' : '📍 Auto-fill'}
                  </button>
                </div>
                <p style={{ color: '#5c3d2e', fontSize: '0.72rem', marginTop: 6 }}>Fill in address above then click Auto-fill to get coordinates automatically.</p>
              </div>

              {/* Invite owner — only on edit */}
              {editing && (
                <div style={{ background: 'rgba(61,78,42,0.1)', border: '1px solid rgba(74,222,128,0.2)', borderRadius: 12, padding: 16 }}>
                  <p style={{ color: '#c9a89a', fontSize: '0.8rem', fontWeight: 700, marginBottom: 6 }}>Invite Store Owner</p>
                  <p style={{ color: '#5c3d2e', fontSize: '0.73rem', marginBottom: 12, lineHeight: 1.5 }}>
                    Send a magic link to the owner's email. They'll click it to set their password and access the store portal.
                  </p>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}
                      placeholder="owner@jayasrisweets.com"
                      style={{ ...inp, flex: 1 }}
                      onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                      onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                    <button type="button" onClick={sendInvite} disabled={inviting || !inviteEmail}
                      style={{ padding: '10px 16px', background: inviting ? '#2a1018' : 'rgba(61,78,42,0.4)', border: '1px solid rgba(74,222,128,0.3)', borderRadius: 9, color: '#4ade80', fontSize: '0.8rem', fontWeight: 700, cursor: inviting ? 'wait' : 'pointer', whiteSpace: 'nowrap' }}>
                      {inviting ? 'Sending...' : 'Send Invite'}
                    </button>
                  </div>
                  {inviteMsg && (
                    <p style={{ marginTop: 8, fontSize: '0.75rem', color: inviteMsg.startsWith('Error') ? '#fca5a5' : '#4ade80', lineHeight: 1.4 }}>{inviteMsg}</p>
                  )}
                </div>
              )}

              {/* Owner account — only on create */}
              {!editing && (
                <div style={{ background: 'rgba(107,26,50,0.1)', border: '1px solid #3d1a28', borderRadius: 12, padding: 16 }}>
                  <p style={{ color: '#c9a89a', fontSize: '0.8rem', fontWeight: 700, marginBottom: 12 }}>
                    Owner Login Account <span style={{ color: '#5c3d2e', fontWeight: 400 }}>(optional)</span>
                  </p>
                  <p style={{ color: '#5c3d2e', fontSize: '0.75rem', marginBottom: 12, lineHeight: 1.5 }}>
                    Enter the store owner's email to create their login. They'll receive an email invitation to set their password and start posting deals.
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <Field label="Owner Name" value={form.owner_name} onChange={v => setForm(f => ({ ...f, owner_name: v }))} placeholder="Raj Patel" />
                    <Field label="Owner Email" value={form.owner_email} onChange={v => setForm(f => ({ ...f, owner_email: v }))} placeholder="raj@patelbros.com" />
                  </div>
                </div>
              )}

              {/* Verified */}
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.verified} onChange={e => setForm(f => ({ ...f, verified: e.target.checked }))} />
                <span style={{ color: '#c9a89a', fontSize: '0.85rem', fontWeight: 600 }}>Mark as Verified</span>
                <span style={{ color: '#5c3d2e', fontSize: '0.75rem' }}>(sends welcome email to owner)</span>
              </label>

              {error   && <div style={{ background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 8, padding: '9px 12px', color: '#fca5a5', fontSize: '0.8rem' }}>{error}</div>}
              {success && <div style={{ background: 'rgba(61,78,42,0.2)', border: '1px solid rgba(74,222,128,0.3)', borderRadius: 8, padding: '9px 12px', color: '#4ade80', fontSize: '0.8rem' }}>{success}</div>}

              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => setModal(false)} style={{ flex: 1, padding: 12, background: 'transparent', border: '1px solid #3d1a28', borderRadius: 10, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.88rem' }}>Cancel</button>
                <button type="submit" disabled={loading} style={{ flex: 2, padding: 12, background: '#6b1a32', border: 'none', borderRadius: 10, color: '#f0e6d6', fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', fontSize: '0.9rem', opacity: loading ? 0.7 : 1 }}>
                  {loading ? 'Saving...' : editing ? 'Save Changes' : 'Add Store'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function Field({ label, value, onChange, placeholder, required }: {
  label: string; value: string; onChange: (v: string) => void
  placeholder?: string; required?: boolean
}) {
  return (
    <div>
      <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>{label}</label>
      <input
        type="text" value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} required={required}
        style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
        onFocus={e => (e.target.style.borderColor = '#6b1a32')}
        onBlur={e => (e.target.style.borderColor = '#3d1a28')}
      />
    </div>
  )
}
