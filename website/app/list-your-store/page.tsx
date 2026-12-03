'use client'
import React, { useState } from 'react'
import Image from 'next/image'

const inp: React.CSSProperties = {
  width: '100%', padding: '12px 14px', borderRadius: 10,
  border: '1.5px solid #e8d9c3', background: '#fdfaf6',
  fontSize: '0.9rem', color: '#2c1810', outline: 'none', boxSizing: 'border-box',
}
const lbl: React.CSSProperties = {
  display: 'block', fontSize: '0.75rem', fontWeight: 700,
  color: '#8b6e58', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6,
}

const BUSINESS_TYPES = [
  {
    value: 'grocery',
    label: 'Store / Grocery',
    sub: 'Desi mart, ethnic grocery, Indian supermarket',
    color: '#6b1a32',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/>
      </svg>
    ),
  },
  {
    value: 'restaurant',
    label: 'Restaurant',
    sub: 'Dine-in, takeout, food service, cloud kitchen',
    color: '#ea580c',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 002-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 00-5 5v6c0 1.1.9 2 2 2h3v7"/>
      </svg>
    ),
  },
  {
    value: 'fast_food',
    label: 'Fast Food',
    sub: 'Quick service, burgers, wraps, street food',
    color: '#f97316',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M3 11l19-9-9 19-2-8-8-2z"/>
      </svg>
    ),
  },
  {
    value: 'cafe',
    label: 'Cafe & Coffee',
    sub: 'Coffee shop, chai, tea, light bites',
    color: '#92400e',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M17 8h1a4 4 0 010 8h-1"/><path d="M3 8h14v9a4 4 0 01-4 4H7a4 4 0 01-4-4V8z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/>
      </svg>
    ),
  },
  {
    value: 'desserts',
    label: 'Desserts & Sweets',
    sub: 'Ice cream, mithai, cakes, sweet shop',
    color: '#db2777',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M12 2a4 4 0 014 4H8a4 4 0 014-4z"/><path d="M8 6v2a4 4 0 008 0V6"/><rect x="5" y="14" width="14" height="8" rx="2"/><path d="M12 14v8"/>
      </svg>
    ),
  },
  {
    value: 'catering',
    label: 'Catering',
    sub: 'Event catering, party food, bulk orders',
    color: '#0369a1',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M3 17l2-4h14l2 4"/><path d="M5 17v2a1 1 0 001 1h12a1 1 0 001-1v-2"/><circle cx="12" cy="9" r="4"/>
      </svg>
    ),
  },
  {
    value: 'food_truck',
    label: 'Food Truck',
    sub: 'Mobile food truck, street vendor, market stall',
    color: '#047857',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
        <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
      </svg>
    ),
  },
  {
    value: 'events',
    label: 'Events',
    sub: 'Food festival, Diwali mela, cultural fair, community event',
    color: '#7c3aed',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
        <circle cx="8" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="15" r="1" fill="currentColor"/><circle cx="16" cy="15" r="1" fill="currentColor"/>
      </svg>
    ),
  },
  {
    value: 'bakery',
    label: 'Bakery / Sweets',
    sub: 'Mithai shop, cakes, sweets, desserts',
    color: '#d97706',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M18 8h1a4 4 0 010 8h-1"/><path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>
      </svg>
    ),
  },
  {
    value: 'halal_butcher',
    label: 'Halal Butcher',
    sub: 'Halal meat, specialty cuts, whole animals',
    color: '#dc2626',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
      </svg>
    ),
  },
  {
    value: 'home_based',
    label: 'Home-based',
    sub: 'Tiffin service, catering, home-cooked food',
    color: '#0891b2',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
      </svg>
    ),
  },
  {
    value: 'mobile',
    label: 'Mobile / Pop-up',
    sub: 'Farmers market, food truck, pop-up vendor',
    color: '#059669',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
        <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
      </svg>
    ),
  },
  {
    value: 'online',
    label: 'Online Only',
    sub: 'Delivery-only, no physical storefront',
    color: '#6366f1',
    icon: (
      <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
        <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
      </svg>
    ),
  },
]

const US_STATES = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ',
  'NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT',
  'VA','WA','WV','WI','WY','DC',
]

const EVENT_TYPES = [
  '', 'Food Festival', 'Diwali Mela', 'Cultural Fair', 'Pop-up Market',
  'Eid Bazaar', 'Holi Festival', 'Navratri Garba', 'Community Fair', 'Other',
]

export default function ListYourStore() {
  const [form, setForm] = useState({
    store_name: '', owner_name: '', email: '', phone: '',
    address: '', city: '', state: '', store_type: '', description: '',
    event_date: '', event_type: '',
  })
  const [status, setStatus] = useState<'idle' | 'submitting' | 'done' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  const set = (k: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(f => ({ ...f, [k]: e.target.value }))

  const isEvent = form.store_type === 'events'
  const selectedType = BUSINESS_TYPES.find(t => t.value === form.store_type)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.store_name.trim() || !form.owner_name.trim() || !form.email.trim()) return
    if (!form.store_type) { setErrorMsg('Please select a business type above.'); setStatus('error'); return }
    setStatus('submitting'); setErrorMsg('')

    const descriptionWithDate = isEvent && form.event_date
      ? `Event Date(s): ${form.event_date}${form.event_type ? `\nEvent Type: ${form.event_type}` : ''}\n\n${form.description}`
      : form.description

    try {
      const res = await fetch('/api/store-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, description: descriptionWithDate }),
      })
      const data = await res.json()
      if (!res.ok) { setErrorMsg(data.error || 'Something went wrong'); setStatus('error'); return }
      setStatus('done')
    } catch {
      setErrorMsg('Network error. Please try again.')
      setStatus('error')
    }
  }

  if (status === 'done') return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ maxWidth: 480, width: '100%', padding: 32, textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
          <svg width="28" height="28" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>
        </div>
        <h2 style={{ fontWeight: 800, fontSize: '1.5rem', color: '#2c1810', marginBottom: 10 }}>Application submitted!</h2>
        <p style={{ color: '#8b6e58', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: 24 }}>
          We received your request for <strong style={{ color: '#2c1810' }}>{form.store_name}</strong>.
          We'll review it and send an invite to <strong style={{ color: '#2c1810' }}>{form.email}</strong> within 24–48 hours.
        </p>
        <a href="/" style={{ display: 'inline-block', padding: '11px 28px', background: '#6b1a32', color: '#f0e6d6', borderRadius: 10, fontWeight: 700, fontSize: '0.9rem', textDecoration: 'none' }}>
          Back to LiveKaart
        </a>
      </div>
    </div>
  )

  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6' }}>
      {/* Nav */}
      <header style={{ background: '#fff', borderBottom: '1px solid #e8d9c3', padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <Image src="/beetroot-icon.png" alt="LiveKaart" width={28} height={28} style={{ objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: '1rem', color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
        </a>
        <a href="/login" style={{ fontSize: '0.85rem', color: '#6b1a32', fontWeight: 600, textDecoration: 'none' }}>Already have an account?</a>
      </header>

      <div style={{ maxWidth: 700, margin: '0 auto', padding: '48px 20px' }}>
        {/* Hero */}
        <div style={{ marginBottom: 40, textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff3ee', border: '1px solid #f5cba7', borderRadius: 9999, padding: '5px 14px', marginBottom: 16 }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#6b1a32' }} />
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#6b1a32', letterSpacing: '0.04em' }}>FOR BUSINESS OWNERS</span>
          </div>
          <h1 style={{ fontWeight: 900, fontSize: '2rem', color: '#2c1810', letterSpacing: '-0.03em', marginBottom: 10 }}>List your business on LiveKaart</h1>
          <p style={{ color: '#8b6e58', fontSize: '1rem', lineHeight: 1.6, maxWidth: 500, margin: '0 auto' }}>
            Reach thousands of South Asian shoppers in your area — stores, restaurants, events, and more. Free to join.
          </p>
        </div>

        {/* Benefits */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 40 }}>
          {[
            { title: 'Free to join',  desc: 'No listing fees or monthly charges' },
            { title: 'Post instantly', desc: 'Deals go live the same day you post'  },
            { title: 'AI-powered',    desc: 'Upload a file — AI creates all listings' },
          ].map(b => (
            <div key={b.title} style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 12, padding: '14px 16px', textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#2c1810', marginBottom: 4 }}>{b.title}</div>
              <div style={{ fontSize: '0.75rem', color: '#8b6e58', lineHeight: 1.4 }}>{b.desc}</div>
            </div>
          ))}
        </div>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* Step 1: Business Type */}
          <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 18, padding: '28px 28px' }}>
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#6b1a32', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>Step 1</div>
              <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', marginBottom: 4 }}>What type of business are you?</h2>
              <p style={{ color: '#8b6e58', fontSize: '0.82rem' }}>Select the option that best describes you.</p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              {BUSINESS_TYPES.map(t => {
                const selected = form.store_type === t.value
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, store_type: t.value, event_date: '', event_type: '' }))}
                    style={{
                      border: `2px solid ${selected ? t.color : '#e8d9c3'}`,
                      background: selected ? `${t.color}0d` : '#fdfaf6',
                      borderRadius: 12,
                      padding: '14px 10px',
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.15s',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ color: selected ? t.color : '#b09880' }}>{t.icon}</div>
                    <div style={{ fontWeight: 700, fontSize: '0.78rem', color: selected ? t.color : '#2c1810', lineHeight: 1.2 }}>{t.label}</div>
                    <div style={{ fontSize: '0.65rem', color: '#8b6e58', lineHeight: 1.3 }}>{t.sub}</div>
                  </button>
                )
              })}
            </div>

            {form.store_type && (
              <div style={{ marginTop: 14, padding: '10px 14px', background: `${selectedType?.color}0d`, border: `1px solid ${selectedType?.color}33`, borderRadius: 8, fontSize: '0.82rem', color: selectedType?.color, fontWeight: 600 }}>
                Selected: {selectedType?.label}
              </div>
            )}
          </div>

          {/* Step 2: Business Details */}
          <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 18, padding: '28px 28px' }}>
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#6b1a32', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>Step 2</div>
              <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810' }}>
                {isEvent ? 'Event Details' : 'Business Details'}
              </h2>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={lbl}>{isEvent ? 'Event Name' : 'Business Name'} *</label>
                <input value={form.store_name} onChange={set('store_name')} required
                  placeholder={isEvent ? 'e.g. Herndon Diwali Mela 2026' : 'e.g. Patel Brothers, Swagat Grocery'}
                  style={inp}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
              </div>

              {/* Event-specific fields */}
              {isEvent && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={lbl}>Event Date(s) *</label>
                      <input value={form.event_date} onChange={set('event_date')} required={isEvent}
                        placeholder="e.g. Oct 18–19, 2026"
                        style={inp}
                        onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                    </div>
                    <div>
                      <label style={lbl}>Event Category</label>
                      <select value={form.event_type} onChange={set('event_type')} style={{ ...inp, color: form.event_type ? '#2c1810' : '#8b6e58' }}>
                        {EVENT_TYPES.map(t => <option key={t} value={t}>{t || '— Select category —'}</option>)}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>City *</label>
                  <input value={form.city} onChange={set('city')} required placeholder={isEvent ? 'Herndon' : 'Herndon'}
                    style={inp}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                </div>
                <div>
                  <label style={lbl}>State *</label>
                  <select value={form.state} onChange={set('state')} required style={{ ...inp, color: form.state ? '#2c1810' : '#8b6e58' }}>
                    <option value="">Select state</option>
                    {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label style={lbl}>{isEvent ? 'Venue Address' : 'Street Address'}</label>
                <input value={form.address} onChange={set('address')}
                  placeholder={isEvent ? 'Venue name and address' : '123 Main St'}
                  style={inp}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
              </div>

              <div>
                <label style={lbl}>{isEvent ? 'About this event' : 'Tell us about your business'}</label>
                <textarea value={form.description} onChange={set('description')} rows={3}
                  placeholder={isEvent
                    ? 'What is featured at this event? Any ticketing, admission, or vendor information...'
                    : 'What do you specialize in? (e.g. South Indian groceries, halal meats, Punjabi food...)'}
                  style={{ ...inp, resize: 'none' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
              </div>
            </div>
          </div>

          {/* Step 3: Contact Info */}
          <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 18, padding: '28px 28px' }}>
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#6b1a32', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>Step 3</div>
              <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810' }}>Your Contact Info</h2>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={lbl}>{isEvent ? 'Organizer Name' : 'Your Name'} *</label>
                <input value={form.owner_name} onChange={set('owner_name')} required
                  placeholder={isEvent ? 'Event organizer or contact name' : 'First and last name'}
                  style={inp}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>Email *</label>
                  <input type="email" value={form.email} onChange={set('email')} required
                    placeholder="you@example.com" style={inp}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                </div>
                <div>
                  <label style={lbl}>Phone</label>
                  <input type="tel" value={form.phone} onChange={set('phone')}
                    placeholder="(703) 555-0100" style={inp}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                </div>
              </div>
            </div>
          </div>

          {status === 'error' && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: '12px 16px', color: '#dc2626', fontSize: '0.85rem', fontWeight: 600 }}>
              {errorMsg}
            </div>
          )}

          <button type="submit" disabled={status === 'submitting'}
            style={{ padding: '15px', background: status === 'submitting' ? '#c9a89a' : '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, fontWeight: 700, fontSize: '1rem', cursor: status === 'submitting' ? 'not-allowed' : 'pointer' }}>
            {status === 'submitting' ? 'Submitting...' : isEvent ? 'Submit Event Application' : 'Submit Application'}
          </button>

          <p style={{ textAlign: 'center', fontSize: '0.75rem', color: '#b09880', lineHeight: 1.5 }}>
            We review every application within 24–48 hours. You'll receive an email invite to set up your account.
          </p>
        </form>
      </div>
    </div>
  )
}
