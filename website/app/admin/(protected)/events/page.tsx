'use client'
import { useState, useEffect, useRef } from 'react'

type Event = {
  id: string
  title: string
  description: string | null
  store_name: string | null
  status: string
  expiry_date: string
  photo_url: string | null
  created_at: string
}
type Store = { id: string; name: string }

const emptyForm = {
  title: '', details: '', store_name: '', business_id: '',
  start_date: new Date().toISOString().split('T')[0],
  start_time: '10:00',
  end_date: new Date().toISOString().split('T')[0],
  end_time: '21:00',
  photo_url: '', status: 'approved',
}

export default function AdminEvents() {
  const [events,   setEvents]   = useState<Event[]>([])
  const [stores,   setStores]   = useState<Store[]>([])
  const [modal,    setModal]    = useState(false)
  const [editing,  setEditing]  = useState<Event | null>(null)
  const [form,     setForm]     = useState({ ...emptyForm })
  const [loading,  setLoading]  = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error,    setError]    = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const load = async () => {
    const [er, sr] = await Promise.all([
      fetch('/api/admin/events', { headers: auth() }),
      fetch('/api/admin/stores', { headers: auth() }),
    ])
    if (er.ok) setEvents(await er.json())
    if (sr.ok) setStores(await sr.json())
  }

  useEffect(() => { load() }, [])

  const parseForm = (ev: Event) => {
    const desc = ev.description ?? ''
    // Format stored by owner: "startDate startTime – endDate endTime\ndetails"
    const timelineMatch = desc.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) – (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/)
    const details = timelineMatch ? desc.slice(timelineMatch[0].length).replace(/^\n/, '') : desc
    return {
      title: ev.title,
      details,
      store_name: ev.store_name ?? '',
      business_id: '',
      start_date: timelineMatch ? timelineMatch[1] : ev.expiry_date,
      start_time: timelineMatch ? timelineMatch[2] : '10:00',
      end_date: timelineMatch ? timelineMatch[3] : ev.expiry_date,
      end_time: timelineMatch ? timelineMatch[4] : '21:00',
      photo_url: ev.photo_url ?? '',
      status: ev.status,
    }
  }

  const openAdd  = () => { setEditing(null); setForm({ ...emptyForm }); setError(''); setModal(true) }
  const openEdit = (ev: Event) => { setEditing(ev); setForm(parseForm(ev)); setError(''); setModal(true) }

  const uploadPhoto = async (file: File) => {
    setUploading(true)
    const fd = new FormData(); fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'events')
    const res = await fetch('/api/admin/upload', { method: 'POST', headers: auth(), body: fd })
    setUploading(false)
    if (res.ok) { const { url } = await res.json(); setForm(f => ({ ...f, photo_url: url })) }
    else setError('Image upload failed')
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (form.end_date < form.start_date) { setError('End date must be after start date'); return }
    setLoading(true); setError('')
    try {
      const timeline = `${form.start_date} ${form.start_time} – ${form.end_date} ${form.end_time}`
      const description = form.details.trim() ? `${timeline}\n${form.details.trim()}` : timeline
      const payload = {
        title: form.title,
        category: 'event',
        description,
        store_name: form.store_name || null,
        business_id: form.business_id || null,
        expiry_date: form.end_date,
        photo_url: form.photo_url || null,
        status: form.status,
      }
      const res = await fetch(editing ? `/api/admin/events/${editing.id}` : '/api/admin/events', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...auth() },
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
    if (!confirm('Delete this event?')) return
    await fetch(`/api/admin/events/${id}`, { method: 'DELETE', headers: auth() }); load()
  }

  const statusColor = (s: string) =>
    s === 'approved' ? { bg: 'rgba(61,78,42,0.4)', fg: '#4ade80' }
    : s === 'pending' ? { bg: 'rgba(100,80,40,0.4)', fg: '#fbbf24' }
    : { bg: 'rgba(220,38,38,0.15)', fg: '#fca5a5' }

  const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' }
  const lbl: React.CSSProperties = { display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }

  const parseDate = (ev: Event) => {
    const m = ev.description?.match(/^(\d{4}-\d{2}-\d{2})/)
    return m ? new Date(m[1]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ev.expiry_date
  }

  return (
    <div style={{ padding: 32, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.4rem', marginBottom: 4 }}>Events</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>{events.length} event{events.length !== 1 ? 's' : ''} total</p>
        </div>
        <button onClick={openAdd} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 10, padding: '10px 20px', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>
          Add Event
        </button>
      </div>

      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #3d1a28' }}>
              {['Photo', 'Event', 'Store', 'Date', 'Status', 'Actions'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', color: '#8b6e58', fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((ev, i) => {
              const sc = statusColor(ev.status)
              return (
                <tr key={ev.id} style={{ borderBottom: i < events.length - 1 ? '1px solid #3d1a28' : 'none' }}>
                  <td style={{ padding: '12px 16px' }}>
                    {ev.photo_url
                      ? <img src={ev.photo_url} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', border: '1px solid #3d1a28' }} />
                      : <div style={{ width: 44, height: 44, borderRadius: 8, background: '#6b1a3222', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg width="18" height="18" fill="none" stroke="#5c3d2e" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        </div>
                    }
                  </td>
                  <td style={{ padding: '12px 16px', color: '#f0e6d6', fontWeight: 600, fontSize: '0.85rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.title}</td>
                  <td style={{ padding: '12px 16px', color: '#c9a89a', fontSize: '0.8rem' }}>{ev.store_name || '—'}</td>
                  <td style={{ padding: '12px 16px', color: '#8b6e58', fontSize: '0.78rem' }}>{parseDate(ev)}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700, background: sc.bg, color: sc.fg }}>{ev.status}</span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => openEdit(ev)} style={{ padding: '5px 12px', background: 'rgba(107,26,50,0.2)', border: '1px solid #6b1a32', borderRadius: 7, color: '#f0e6d6', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>Edit</button>
                      <button onClick={() => del(ev.id)} style={{ padding: '5px 12px', background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 7, color: '#fca5a5', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>Delete</button>
                    </div>
                  </td>
                </tr>
              )
            })}
            {!events.length && (
              <tr><td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#5c3d2e', fontSize: '0.88rem' }}>No events yet. Click "Add Event" to get started.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {modal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={() => setModal(false)}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, width: '100%', maxWidth: 580, maxHeight: '90vh', overflow: 'hidden', display: 'flex' }} onClick={e => e.stopPropagation()}>
          <div style={{ padding: 32, overflowY: 'auto', flex: 1, minWidth: 0 }}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.1rem', marginBottom: 24 }}>{editing ? 'Edit Event' : 'Add New Event'}</h2>

            <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* Photo */}
              <div>
                <label style={lbl}>Event Photo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {form.photo_url
                    ? <img src={form.photo_url} alt="" style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', border: '1px solid #3d1a28' }} />
                    : <div style={{ width: 64, height: 64, borderRadius: 10, background: '#0f0609', border: '1px dashed #3d1a28', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <svg width="22" height="22" fill="none" stroke="#5c3d2e" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      </div>
                  }
                  <button type="button" onClick={() => fileRef.current?.click()}
                    style={{ padding: '8px 16px', background: 'rgba(107,26,50,0.2)', border: '1px solid #6b1a32', borderRadius: 8, color: '#f0e6d6', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
                    {uploading ? 'Uploading...' : 'Upload Photo'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) uploadPhoto(e.target.files[0]) }} />
                </div>
              </div>

              {/* Event name */}
              <div>
                <label style={lbl}>Event Name *</label>
                <input type="text" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Eid Sale, Mango Festival, Grand Opening" required
                  style={inp} onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
              </div>

              {/* Store */}
              <div>
                <label style={lbl}>Store</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select value={form.business_id} onChange={e => {
                    const s = stores.find(x => x.id === e.target.value)
                    setForm(p => ({ ...p, business_id: e.target.value, store_name: s ? s.name : p.store_name }))
                  }} style={{ ...inp, flex: 1 }}>
                    <option value="">— Pick a store —</option>
                    {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <input type="text" value={form.store_name} onChange={e => setForm(p => ({ ...p, store_name: e.target.value, business_id: '' }))}
                  placeholder="Or type store name manually"
                  style={{ ...inp, marginTop: 6 }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
              </div>

              {/* Start */}
              <div>
                <label style={lbl}>Start</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <input type="date" value={form.start_date} onChange={e => { setForm(p => ({ ...p, start_date: e.target.value, end_date: p.end_date < e.target.value ? e.target.value : p.end_date })) }}
                    style={inp} onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                  <input type="time" value={form.start_time} onChange={e => setForm(p => ({ ...p, start_time: e.target.value }))}
                    style={inp} onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                </div>
              </div>

              {/* End */}
              <div>
                <label style={lbl}>End</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <input type="date" value={form.end_date} min={form.start_date} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))}
                    style={inp} onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                  <input type="time" value={form.end_time} onChange={e => setForm(p => ({ ...p, end_time: e.target.value }))}
                    style={inp} onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
                </div>
              </div>

              {/* Details */}
              <div>
                <label style={lbl}>Details (optional)</label>
                <textarea value={form.details} onChange={e => setForm(p => ({ ...p, details: e.target.value }))}
                  placeholder="What's happening? Entry fee, special offers, location..." rows={3}
                  style={{ ...inp, resize: 'vertical', fontFamily: 'inherit' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
              </div>

              {/* Status */}
              <div>
                <label style={lbl}>Status</label>
                <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))} style={inp}>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              {error && <div style={{ background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 8, padding: '9px 12px', color: '#fca5a5', fontSize: '0.8rem' }}>{error}</div>}

              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => setModal(false)} style={{ flex: 1, padding: '12px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 10, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.88rem' }}>Cancel</button>
                <button type="submit" disabled={loading} style={{ flex: 2, padding: '12px', background: '#6b1a32', border: 'none', borderRadius: 10, color: '#f0e6d6', fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', fontSize: '0.9rem', opacity: loading ? 0.7 : 1 }}>
                  {loading ? 'Saving...' : editing ? 'Save Changes' : 'Add Event'}
                </button>
              </div>
            </form>
          </div>
          </div>
        </div>
      )}
    </div>
  )
}
