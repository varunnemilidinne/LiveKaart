'use client'
import { useState, useEffect, useRef } from 'react'

type Deal = { id: string; title: string; price: number | null; category: string; store_name: string | null; status: string; expiry_date: string; photo_url: string | null; created_at: string }
type Store = { id: string; name: string }

const CATS = [
  'Produce', 'Dairy', 'Meat', 'Halal Meat', 'Seafood', 'Frozen', 'Bakery',
  'Snacks', 'Beverages', 'Breakfast', 'Rice & Grains', 'Dal & Lentils',
  'Spices', 'Pasta', 'Oils & Sauces', 'Household', 'Bulk', 'Other',
]

// All US grocery chains — national + regional
const CHAIN_STORES = [
  // National
  'Walmart', 'Target', 'Costco', "Sam's Club", 'Whole Foods', "Trader Joe's", 'ALDI', 'Sprouts',
  // Kroger family
  'Kroger', 'Fred Meyer', 'King Soopers', "Ralph's", "Fry's Food", "Smith's Food",
  'Harris Teeter', 'QFC', "Mariano's", 'Pick n Save', 'Dillons', 'Food 4 Less',
  // Albertsons
  'Albertsons', 'Safeway', 'Vons', 'Jewel-Osco', "Shaw's", 'Acme Markets',
  'Randalls', 'Tom Thumb', 'United Supermarkets', 'Carrs',
  // Ahold Delhaize
  'Stop & Shop', 'Giant Food', "Giant/Martin's", 'Food Lion', 'Hannaford', 'Tops Markets',
  // Regional powerhouses
  'Publix', 'H-E-B', 'Meijer', 'Wegmans', 'Hy-Vee', 'WinCo Foods',
  'Market Basket', 'Stater Bros.', 'Winn-Dixie', 'Grocery Outlet', 'Lidl',
  "BJ's Wholesale", 'The Fresh Market', 'Brookshire', 'IGA',
  // Asian / Ethnic
  'H Mart', '99 Ranch Market', 'Seafood City', 'Lotte Plaza', 'Patel Brothers',
]

const emptyForm = { title: '', description: '', price: '', original_price: '', category: 'Produce', business_id: '', store_name: '', city: '', expiry_date: '', photo_url: '', status: 'approved' }

export default function AdminDeals() {
  const [deals, setDeals]   = useState<Deal[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [modal, setModal]   = useState(false)
  const [editing, setEditing] = useState<Deal | null>(null)
  const [form, setForm]     = useState({ ...emptyForm })
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError]   = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    const [dr, sr] = await Promise.all([
      fetch('/api/admin/deals', { headers: authHeader() }),
      fetch('/api/admin/stores', { headers: authHeader() }),
    ])
    if (dr.ok) setDeals((await dr.json()).filter((d: Deal) => d.category !== 'event'))
    if (sr.ok) setStores(await sr.json())
  }

  useEffect(() => { load() }, [])

  const openAdd = () => { setEditing(null); setForm({ ...emptyForm }); setError(''); setModal(true) }
  const openEdit = (d: Deal) => {
    setEditing(d)
    setForm({ title: d.title, description: '', price: d.price?.toString() || '', original_price: (d as any).original_price?.toString() || '', category: d.category, business_id: '', store_name: d.store_name || '', city: '', expiry_date: d.expiry_date, photo_url: d.photo_url || '', status: d.status })
    setError(''); setModal(true)
  }

  const uploadPhoto = async (file: File) => {
    setUploading(true)
    const fd = new FormData(); fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'deals')
    const token = localStorage.getItem('lk_admin_token') ?? ''
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    })
    setUploading(false)
    if (res.ok) { const { url } = await res.json(); setForm(f => ({ ...f, photo_url: url })) }
    else setError('Image upload failed')
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError('')
    try {
      const payload = { ...form, price: form.price ? parseFloat(form.price) : null }
      const res = await fetch(editing ? `/api/admin/deals/${editing.id}` : '/api/admin/deals', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify(payload),
      })
      if (res.ok) { setModal(false); load() }
      else {
        const d = await res.json().catch(() => ({}))
        setError(d.error || `Save failed (${res.status})`)
      }
    } catch (err: any) {
      setError(err.message || 'Network error — try again')
    } finally {
      setLoading(false)
    }
  }

  const del = async (id: string) => {
    if (!confirm('Delete this deal?')) return
    await fetch(`/api/admin/deals/${id}`, { method: 'DELETE', headers: authHeader() }); load()
  }

  const statusColor = (s: string) => s === 'approved' ? { bg: 'rgba(61,78,42,0.4)', fg: '#4ade80' } : s === 'pending' ? { bg: 'rgba(100,80,40,0.4)', fg: '#fbbf24' } : { bg: 'rgba(220,38,38,0.15)', fg: '#fca5a5' }

  return (
    <div style={{ padding: 32, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.4rem', marginBottom: 4 }}>Deals</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>{deals.length} deal{deals.length !== 1 ? 's' : ''} in the database</p>
        </div>
        <button onClick={openAdd} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 10, padding: '10px 20px', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>
          Add Deal
        </button>
      </div>

      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #3d1a28' }}>
              {['Photo', 'Title', 'Store', 'Category', 'Price', 'Expires', 'Status', 'Actions'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', color: '#8b6e58', fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {deals.map((d, i) => {
              const sc = statusColor(d.status)
              return (
                <tr key={d.id} style={{ borderBottom: i < deals.length - 1 ? '1px solid #3d1a28' : 'none' }}>
                  <td style={{ padding: '12px 16px' }}>
                    {d.photo_url
                      ? <img src={d.photo_url} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', border: '1px solid #3d1a28' }} />
                      : <div style={{ width: 36, height: 36, borderRadius: 8, background: '#6b1a3222', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg width="16" height="16" fill="none" stroke="#5c3d2e" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        </div>
                    }
                  </td>
                  <td style={{ padding: '12px 16px', color: '#f0e6d6', fontWeight: 600, fontSize: '0.85rem', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</td>
                  <td style={{ padding: '12px 16px', color: '#c9a89a', fontSize: '0.8rem' }}>{d.store_name || '—'}</td>
                  <td style={{ padding: '12px 16px', color: '#8b6e58', fontSize: '0.78rem' }}>{d.category}</td>
                  <td style={{ padding: '12px 16px', color: '#f0e6d6', fontWeight: 700, fontSize: '0.88rem' }}>{d.price != null ? `$${d.price}` : '—'}</td>
                  <td style={{ padding: '12px 16px', color: '#8b6e58', fontSize: '0.78rem' }}>{d.expiry_date}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700, background: sc.bg, color: sc.fg }}>{d.status}</span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => openEdit(d)} style={{ padding: '5px 12px', background: 'rgba(107,26,50,0.2)', border: '1px solid #6b1a32', borderRadius: 7, color: '#f0e6d6', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>Edit</button>
                      <button onClick={() => del(d.id)} style={{ padding: '5px 12px', background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 7, color: '#fca5a5', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>Delete</button>
                    </div>
                  </td>
                </tr>
              )
            })}
            {!deals.length && (
              <tr><td colSpan={8} style={{ padding: 40, textAlign: 'center', color: '#5c3d2e', fontSize: '0.88rem' }}>No deals yet. Click "Add Deal" to get started.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {modal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={() => setModal(false)}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 32, width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.1rem', marginBottom: 24 }}>{editing ? 'Edit Deal' : 'Add New Deal'}</h2>

            <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Photo upload */}
              <div>
                <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>Product Photo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {form.photo_url
                    ? <img src={form.photo_url} alt="" style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', border: '1px solid #3d1a28' }} />
                    : <div style={{ width: 64, height: 64, borderRadius: 10, background: '#0f0609', border: '1px dashed #3d1a28', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <svg width="22" height="22" fill="none" stroke="#5c3d2e" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      </div>
                  }
                  <button type="button" onClick={() => fileRef.current?.click()}
                    style={{ padding: '8px 16px', background: 'rgba(107,26,50,0.2)', border: '1px solid #6b1a32', borderRadius: 8, color: '#f0e6d6', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
                    {uploading ? 'Uploading...' : 'Upload Photo'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) uploadPhoto(e.target.files[0]) }} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ gridColumn: '1/-1' }}>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Product Title *</label>
                  <input type="text" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Basmati Rice 10lb" required
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                </div>

                <div>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Deal Price ($) *</label>
                  <input type="number" step="0.01" value={form.price} onChange={e => setForm(p => ({ ...p, price: e.target.value }))} placeholder="9.99" required
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                </div>

                <div>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Original Price ($) <span style={{ color: '#5c3d2e', fontWeight: 400 }}>(shown crossed out)</span></label>
                  <input type="number" step="0.01" value={form.original_price} onChange={e => setForm(p => ({ ...p, original_price: e.target.value }))} placeholder="14.99"
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                </div>

                <div>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Expiry Date *</label>
                  <input type="date" value={form.expiry_date} onChange={e => setForm(p => ({ ...p, expiry_date: e.target.value }))} required
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                </div>

                <div>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Category *</label>
                  <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}>
                    {CATS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Status</label>
                  <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}>
                    <option value="approved">Approved</option>
                    <option value="pending">Pending</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>

                <div style={{ gridColumn: '1/-1' }}>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Store *</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select
                      value={CHAIN_STORES.includes(form.store_name) ? form.store_name : '__custom__'}
                      onChange={e => {
                        if (e.target.value !== '__custom__') setForm(p => ({ ...p, store_name: e.target.value, business_id: '' }))
                        else setForm(p => ({ ...p, store_name: '' }))
                      }}
                      style={{ flex: 1, padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}>
                      <option value="__custom__">— Chain store —</option>
                      <optgroup label="National">
                        {CHAIN_STORES.slice(0, 8).map(s => <option key={s} value={s}>{s}</option>)}
                      </optgroup>
                      <optgroup label="Kroger Family">
                        {CHAIN_STORES.slice(8, 20).map(s => <option key={s} value={s}>{s}</option>)}
                      </optgroup>
                      <optgroup label="Albertsons">
                        {CHAIN_STORES.slice(20, 30).map(s => <option key={s} value={s}>{s}</option>)}
                      </optgroup>
                      <optgroup label="Ahold Delhaize">
                        {CHAIN_STORES.slice(30, 36).map(s => <option key={s} value={s}>{s}</option>)}
                      </optgroup>
                      <optgroup label="Regional">
                        {CHAIN_STORES.slice(36, 51).map(s => <option key={s} value={s}>{s}</option>)}
                      </optgroup>
                      <optgroup label="Asian / Ethnic">
                        {CHAIN_STORES.slice(51).map(s => <option key={s} value={s}>{s}</option>)}
                      </optgroup>
                    </select>
                    <select value={form.business_id} onChange={e => {
                      const s = stores.find(x => x.id === e.target.value)
                      if (s) setForm(p => ({ ...p, business_id: e.target.value, store_name: s.name }))
                    }}
                      style={{ flex: 1, padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}>
                      <option value="">— Local store —</option>
                      {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <input type="text" value={form.store_name} onChange={e => setForm(p => ({ ...p, store_name: e.target.value, business_id: '' }))}
                    placeholder="Or type a store name manually"
                    style={{ width: '100%', marginTop: 6, padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.85rem', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                  {form.store_name && <p style={{ color: '#4ade80', fontSize: '0.72rem', marginTop: 4 }}>Posting for: <strong>{form.store_name}</strong></p>}
                </div>

                <div style={{ gridColumn: '1/-1' }}>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Description</label>
                  <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Optional details about this deal..." rows={2}
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'inherit' }}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                </div>
              </div>

              {error && <div style={{ background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 8, padding: '9px 12px', color: '#fca5a5', fontSize: '0.8rem' }}>{error}</div>}

              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => setModal(false)} style={{ flex: 1, padding: '12px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 10, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.88rem' }}>Cancel</button>
                <button type="submit" disabled={loading} style={{ flex: 2, padding: '12px', background: '#6b1a32', border: 'none', borderRadius: 10, color: '#f0e6d6', fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', fontSize: '0.9rem', opacity: loading ? 0.7 : 1 }}>
                  {loading ? 'Saving...' : editing ? 'Save Changes' : 'Add Deal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
