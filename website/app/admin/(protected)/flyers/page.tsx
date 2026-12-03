'use client'
import { useState, useEffect, useRef } from 'react'

const CHAIN_STORES = [
  'Walmart','Target','Costco',"Sam's Club",'Whole Foods',"Trader Joe's",'ALDI','Sprouts',
  'Kroger','Fred Meyer','King Soopers',"Ralph's","Fry's Food","Smith's Food",
  'Harris Teeter','QFC',"Mariano's",'Pick n Save','Dillons','Food 4 Less',
  'Albertsons','Safeway','Vons','Jewel-Osco',"Shaw's",'Acme Markets',
  'Randalls','Tom Thumb','United Supermarkets','Carrs',
  'Stop & Shop','Giant Food',"Giant/Martin's",'Food Lion','Hannaford','Tops Markets',
  'Publix','H-E-B','Meijer','Wegmans','Hy-Vee','WinCo Foods',
  'Market Basket','Stater Bros.','Winn-Dixie','Grocery Outlet','Lidl',
  "BJ's Wholesale",'The Fresh Market','Brookshire','IGA',
  'H Mart','99 Ranch Market','Seafood City','Lotte Plaza','Patel Brothers',
]

type Flyer = { id: string; store_name: string; title: string; image_url: string; valid_from: string; valid_until: string; created_at: string }

const today = () => new Date().toISOString().split('T')[0]
const nextWeek = () => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString().split('T')[0] }

export default function FlyersPage() {
  const [flyers, setFlyers]     = useState<Flyer[]>([])
  const [modal, setModal]       = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const [preview, setPreview]   = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const [form, setForm] = useState({
    store_name: '',
    title: '',
    image_url: '',
    valid_from: today(),
    valid_until: nextWeek(),
  })

  const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    const res = await fetch('/api/admin/flyers', { headers: authHeader() })
    if (res.ok) setFlyers(await res.json())
  }

  useEffect(() => { load() }, [])

  const handleFile = async (file: File) => {
    setUploading(true); setError('')
    setPreview(URL.createObjectURL(file))
    const fd = new FormData(); fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'flyers')
    const token = localStorage.getItem('lk_admin_token') ?? ''
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    })
    setUploading(false)
    if (res.ok) { const { url } = await res.json(); setForm(f => ({ ...f, image_url: url })) }
    else setError('Image upload failed')
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.store_name) { setError('Select a store'); return }
    if (!form.image_url)  { setError('Upload a flyer image'); return }
    setSaving(true); setError('')
    const title = form.title || `${form.store_name} Weekly Ad`
    const res = await fetch('/api/admin/flyers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ ...form, title }),
    })
    setSaving(false)
    if (res.ok) { setModal(false); resetForm(); load() }
    else { const d = await res.json(); setError(d.error || 'Failed to save') }
  }

  const del = async (id: string) => {
    if (!confirm('Delete this flyer?')) return
    await fetch(`/api/admin/flyers/${id}`, { method: 'DELETE', headers: authHeader() }); load()
  }

  const resetForm = () => {
    setForm({ store_name: '', title: '', image_url: '', valid_from: today(), valid_until: nextWeek() })
    setPreview(''); setError('')
  }

  const openModal = () => { resetForm(); setModal(true) }

  const isLive = (f: Flyer) => {
    const now = today()
    return f.valid_from <= now && f.valid_until >= now
  }
  const isUpcoming = (f: Flyer) => f.valid_from > today()
  const isExpired  = (f: Flyer) => f.valid_until < today()

  const S: React.CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

  return (
    <div style={{ padding: 32, ...S }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.4rem', marginBottom: 4 }}>Store Flyers</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>Upload weekly circulars & deal posters per store. Goes live instantly, auto-removes after expiry.</p>
        </div>
        <button onClick={openModal} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 10, padding: '10px 20px', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>
          Upload Flyer
        </button>
      </div>

      {/* Flyers grid */}
      {flyers.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 32px', background: '#1a0a0f', borderRadius: 16, border: '1px solid #3d1a28' }}>
          <p style={{ color: '#5c3d2e', fontSize: '0.9rem' }}>No flyers yet. Upload your first store circular to get started.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {flyers.map(f => {
            const live = isLive(f); const upcoming = isUpcoming(f); const expired = isExpired(f)
            const badge = live ? { label: 'LIVE', color: '#4ade80', bg: 'rgba(61,78,42,0.5)' }
              : upcoming ? { label: 'SCHEDULED', color: '#fbbf24', bg: 'rgba(100,80,40,0.4)' }
              : { label: 'EXPIRED', color: '#f87171', bg: 'rgba(220,38,38,0.15)' }
            return (
              <div key={f.id} style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, overflow: 'hidden' }}>
                <div style={{ position: 'relative' }}>
                  <img src={f.image_url} alt={f.title} style={{ width: '100%', height: 180, objectFit: 'cover', display: 'block' }} />
                  <span style={{ position: 'absolute', top: 10, left: 10, fontSize: 10, fontWeight: 800, padding: '3px 9px', borderRadius: 9999, background: badge.bg, color: badge.color, letterSpacing: '0.06em' }}>{badge.label}</span>
                </div>
                <div style={{ padding: '14px 16px' }}>
                  <p style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.9rem', marginBottom: 4 }}>{f.store_name}</p>
                  <p style={{ color: '#c9a89a', fontSize: '0.78rem', marginBottom: 8 }}>{f.title}</p>
                  <p style={{ color: '#5c3d2e', fontSize: '0.72rem', marginBottom: 12 }}>
                    {f.valid_from} → {f.valid_until}
                  </p>
                  <button onClick={() => del(f.id)} style={{ padding: '5px 14px', background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 7, color: '#fca5a5', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
                    Remove
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Upload modal */}
      {modal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={() => setModal(false)}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 32, width: '100%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.1rem', marginBottom: 24 }}>Upload Store Flyer</h2>

            <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Store picker */}
              <div>
                <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Store *</label>
                <select value={form.store_name} onChange={e => setForm(p => ({ ...p, store_name: e.target.value, title: e.target.value ? `${e.target.value} Weekly Ad` : '' }))}
                  required style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: form.store_name ? '#f0e6d6' : '#5c3d2e', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}>
                  <option value="">— Select a store —</option>
                  {CHAIN_STORES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              {/* Title */}
              <div>
                <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Ad Title</label>
                <input type="text" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Walmart Weekly Ad Jun 15–21"
                  style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => (e.target.style.borderColor='#6b1a32')} onBlur={e => (e.target.style.borderColor='#3d1a28')} />
              </div>

              {/* Flyer image upload */}
              <div>
                <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>Flyer / Poster Image *</label>
                <div
                  onClick={() => fileRef.current?.click()}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f) }}
                  style={{ border: '2px dashed #3d1a28', borderRadius: 12, padding: '24px', textAlign: 'center', cursor: 'pointer', background: '#0f0609', transition: 'border-color 0.15s' }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor='#6b1a32')}
                  onMouseLeave={e => (e.currentTarget.style.borderColor='#3d1a28')}>
                  {preview ? (
                    <img src={preview} alt="preview" style={{ maxHeight: 200, maxWidth: '100%', borderRadius: 8, objectFit: 'contain' }} />
                  ) : (
                    <>
                      <svg width="40" height="40" fill="none" stroke="#5c3d2e" strokeWidth="1.5" viewBox="0 0 24 24" style={{ margin: '0 auto 12px' }}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" strokeLinecap="round"/></svg>
                      <p style={{ color: '#5c3d2e', fontSize: '0.85rem' }}>Drop flyer image here or click to browse</p>
                      <p style={{ color: '#3d1a28', fontSize: '0.72rem', marginTop: 4 }}>PNG, JPG, WEBP — screenshot from the store's website works great</p>
                    </>
                  )}
                  {uploading && <p style={{ color: '#fbbf24', fontSize: '0.8rem', marginTop: 8 }}>Uploading...</p>}
                </div>
                <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]) }} />
              </div>

              {/* Date range */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Valid From *</label>
                  <input type="date" value={form.valid_from} onChange={e => setForm(p => ({ ...p, valid_from: e.target.value }))} required
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor='#6b1a32')} onBlur={e => (e.target.style.borderColor='#3d1a28')} />
                </div>
                <div>
                  <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Valid Until *</label>
                  <input type="date" value={form.valid_until} onChange={e => setForm(p => ({ ...p, valid_until: e.target.value }))} required
                    style={{ width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor='#6b1a32')} onBlur={e => (e.target.style.borderColor='#3d1a28')} />
                </div>
              </div>

              <div style={{ background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)', borderRadius: 8, padding: '10px 14px', fontSize: '0.78rem', color: '#4ade80' }}>
                Goes live immediately on the store page. Auto-removed on {form.valid_until || '—'}.
              </div>

              {error && <div style={{ background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 8, padding: '9px 12px', color: '#fca5a5', fontSize: '0.8rem' }}>{error}</div>}

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button type="button" onClick={() => setModal(false)} style={{ flex: 1, padding: '12px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 10, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.88rem' }}>Cancel</button>
                <button type="submit" disabled={saving || uploading} style={{ flex: 2, padding: '12px', background: '#6b1a32', border: 'none', borderRadius: 10, color: '#f0e6d6', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.9rem', opacity: saving ? 0.7 : 1 }}>
                  {saving ? 'Posting...' : 'Post Flyer — Go Live Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
