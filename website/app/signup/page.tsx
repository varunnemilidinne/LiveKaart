'use client'
import { useState, useRef } from 'react'
import Image from 'next/image'
import { supabase } from '../lib/supabase'
import ImageAdjuster from '../components/ImageAdjuster'

const F = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const G = { fontFamily: 'Georgia, serif' }

const STORE_TYPES = [
  { value: 'grocery',       label: 'Grocery Store' },
  { value: 'restaurant',    label: 'Restaurant' },
  { value: 'events',        label: 'Events' },
  { value: 'bakery',        label: 'Bakery / Sweets' },
  { value: 'halal_butcher', label: 'Halal Butcher' },
  { value: 'home_based',    label: 'Home-based' },
  { value: 'mobile',        label: 'Mobile / Pop-up' },
  { value: 'online',        label: 'Online Only' },
  { value: 'other',         label: 'Other' },
]

type UserType = 'customer' | 'owner' | null

const inp: React.CSSProperties = {
  width: '100%', padding: '12px 14px', border: '1.5px solid #e8d9c3',
  borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box',
}
const focusColor = '#6b1a32'

function Field({ label, sublabel, children }: { label: string; sublabel?: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>
        {label}{sublabel && <span style={{ fontWeight: 400, color: '#8b6e58' }}>{' '}{sublabel}</span>}
      </label>
      {children}
    </div>
  )
}

export default function SignupPage() {
  const [userType,      setUserType]      = useState<UserType>(null)
  const [email,         setEmail]         = useState('')
  const [password,      setPassword]      = useState('')
  const [name,          setName]          = useState('')
  const [phone,         setPhone]         = useState('')
  const [homeZip,       setHomeZip]       = useState('')
  const [homeCity,      setHomeCity]      = useState('')
  const [homeState,     setHomeState]     = useState('')

  // Store owner fields
  const [storeName,     setStoreName]     = useState('')
  const [storeType,     setStoreType]     = useState('')
  const [storeAddress,  setStoreAddress]  = useState('')
  const [storeCity,     setStoreCity]     = useState('')
  const [storeState,    setStoreState]    = useState('')
  const [storeZip,      setStoreZip]      = useState('')
  const [storePhone,    setStorePhone]    = useState('')
  const [storeWebsite,  setStoreWebsite]  = useState('')
  const [storeLat,      setStoreLat]      = useState('')
  const [storeLng,      setStoreLng]      = useState('')
  const [logoFile,      setLogoFile]      = useState<File | null>(null)
  const [logoPreview,   setLogoPreview]   = useState<string | null>(null)
  const [logoAdjustSrc, setLogoAdjustSrc] = useState<string | null>(null)
  const [geocoding,     setGeocoding]     = useState(false)

  const [error,         setError]         = useState('')
  const [loading,       setLoading]       = useState(false)
  const [success,       setSuccess]       = useState(false)
  const [awaitingCode,  setAwaitingCode]  = useState(false)
  const [code,          setCode]          = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const onLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setLogoAdjustSrc(URL.createObjectURL(f))
    e.target.value = ''
  }

  const autoFillCoords = async () => {
    const query = [storeAddress, storeCity, storeState, storeZip].filter(Boolean).join(', ')
    if (!query) { setError('Enter at least the street address first.'); return }
    setGeocoding(true); setError('')
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`,
        { headers: { 'Accept-Language': 'en' } }
      )
      const data = await res.json()
      if (data[0]) {
        setStoreLat(parseFloat(data[0].lat).toFixed(6))
        setStoreLng(parseFloat(data[0].lon).toFixed(6))
      } else {
        setError('Address not found. Enter coordinates manually.')
      }
    } catch {
      setError('Geocoding failed. Enter coordinates manually.')
    }
    setGeocoding(false)
  }

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userType) { setError('Please select account type.'); return }
    if (!name.trim()) { setError('Please enter your full name.'); return }
    if (!phone.trim()) { setError('Please enter your phone number.'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return }
    if (userType === 'owner') {
      if (!storeName.trim()) { setError('Please enter your store name.'); return }
      if (!storeType) { setError('Please select a business type.'); return }
      if (!storeAddress.trim()) { setError('Please enter your store address.'); return }
      if (!storeCity.trim()) { setError('Please enter your store city.'); return }
    }
    setLoading(true); setError('')

    // Upload logo if provided
    let logoUrl: string | undefined
    if (userType === 'owner' && logoFile) {
      try {
        const form = new FormData()
        form.append('file', logoFile)
        const upRes = await fetch('/api/signup/upload-logo', { method: 'POST', body: form })
        if (upRes.ok) {
          const upData = await upRes.json()
          logoUrl = upData.url
        }
      } catch { /* non-fatal */ }
    }

    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
          phone,
          home_zip:   userType === 'customer' ? homeZip.trim()   || undefined : undefined,
          home_city:  userType === 'customer' ? homeCity.trim()  || undefined : undefined,
          home_state: userType === 'customer' ? homeState.trim() || undefined : undefined,
          role:       userType === 'owner' ? 'owner' : 'user',
          store_name:    userType === 'owner' ? storeName    : undefined,
          store_type:    userType === 'owner' ? storeType    : undefined,
          store_address: userType === 'owner' ? storeAddress : undefined,
          store_city:    userType === 'owner' ? storeCity    : undefined,
          store_state:   userType === 'owner' ? storeState   || undefined : undefined,
          store_zip:     userType === 'owner' ? storeZip     || undefined : undefined,
          store_phone:   userType === 'owner' ? storePhone   || undefined : undefined,
          store_website: userType === 'owner' ? storeWebsite || undefined : undefined,
          store_lat:     userType === 'owner' ? storeLat     || undefined : undefined,
          store_lng:     userType === 'owner' ? storeLng     || undefined : undefined,
          store_logo:    logoUrl,
        },
      },
    })

    if (authError) {
      const msg = authError.message.toLowerCase()
      if (msg.includes('already registered') || msg.includes('user already') || msg.includes('already in use')) {
        setError('ALREADY_EXISTS')
      } else {
        setError(authError.message)
      }
      setLoading(false); return
    }
    if (data?.user?.identities?.length === 0) {
      setError('ALREADY_EXISTS'); setLoading(false); return
    }

    // Create store request so admin can review and approve
    if (userType === 'owner') {
      try {
        await fetch('/api/account/request-store-access', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            owner_name:  name,
            store_name:  storeName,
            address:     storeAddress,
            city:        storeCity,
            state:       storeState || null,
            phone:       storePhone || null,
            store_type:  storeType,
            website:     storeWebsite || null,
            zip:         storeZip || null,
            description: logoUrl ? `Logo: ${logoUrl}` : null,
          }),
        })
      } catch { /* non-fatal */ }
    }

    // Code-based confirmation: enter the 6-digit code on this page, no link.
    setAwaitingCode(true); setLoading(false)
  }

  const verifyCode = async () => {
    if (code.trim().length !== 6) { setError('Enter the 6-digit code.'); return }
    setLoading(true); setError('')
    const { data, error: err } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' })
    setLoading(false)
    if (err) { setError('Wrong or expired code. Check your email or resend a new one.'); return }
    // Route by role: owners to their portal, shoppers to the home feed.
    const role = data.user?.user_metadata?.role
    window.location.href = role === 'owner' ? '/store-portal' : '/'
  }

  const resendCode = async () => {
    setLoading(true); setError('')
    const { error: err } = await supabase.auth.resend({ type: 'signup', email: email.trim() })
    setLoading(false)
    setError(err ? err.message : 'A new code was sent to your email.')
  }

  if (awaitingCode) {
    return (
      <div style={{ minHeight: '100vh', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', ...F }}>
        <div style={{ textAlign: 'center', maxWidth: 420, padding: 32, width: '100%' }}>
          <div style={{ width: 64, height: 64, background: '#6b1a3211', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
            <svg width="28" height="28" fill="none" stroke="#6b1a32" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>
          </div>
          <h2 style={{ ...G, fontWeight: 700, fontSize: '1.5rem', color: '#2c1810', marginBottom: 8 }}>Enter your code</h2>
          <p style={{ color: '#8b6e58', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 24 }}>
            We sent a 6-digit code to <strong>{email}</strong>.<br />
            Enter it to finish creating your {userType === 'owner' ? 'store owner' : 'shopper'} account.
          </p>
          <input
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            inputMode="numeric"
            style={{ width: '100%', padding: '14px 16px', fontSize: '1.5rem', letterSpacing: '0.4em', textAlign: 'center', borderRadius: 12, border: '1.5px solid #e8d9c3', color: '#2c1810', outline: 'none', marginBottom: 14, boxSizing: 'border-box', fontFamily: 'monospace' }}
          />
          {error && <p style={{ color: error.includes('sent') ? '#16a34a' : '#dc2626', fontSize: '0.85rem', marginBottom: 14 }}>{error}</p>}
          <button onClick={verifyCode} disabled={loading}
            style={{ width: '100%', background: '#6b1a32', color: '#f0e6d6', padding: '14px', borderRadius: 12, fontWeight: 700, fontSize: '0.95rem', border: 'none', cursor: 'pointer', marginBottom: 12, opacity: loading ? 0.6 : 1 }}>
            {loading ? 'Verifying...' : 'Verify & continue'}
          </button>
          <button onClick={resendCode} disabled={loading}
            style={{ background: 'none', border: 'none', color: '#6b1a32', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}>
            Resend code
          </button>
        </div>
      </div>
    )
  }

  if (success) {
    return (
      <div style={{ minHeight: '100vh', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', ...F }}>
        <div style={{ textAlign: 'center', maxWidth: 420, padding: 32 }}>
          <div style={{ width: 64, height: 64, background: '#6b1a3211', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
            <svg width="28" height="28" fill="none" stroke="#6b1a32" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
          </div>
          <h2 style={{ ...G, fontWeight: 700, fontSize: '1.5rem', color: '#2c1810', marginBottom: 10 }}>Check your email</h2>
          <p style={{ color: '#8b6e58', fontSize: '0.9rem', lineHeight: 1.6 }}>
            We sent a confirmation link to <strong>{email}</strong>.<br />
            Click it to activate your {userType === 'owner' ? 'store owner' : 'shopper'} account.
          </p>
          {userType === 'owner' && (
            <div style={{ marginTop: 20, background: '#f0fdf4', border: '1px solid #d1fae5', borderRadius: 12, padding: '12px 16px', fontSize: '0.82rem', color: '#3d4e2a', textAlign: 'left' }}>
              Your store application for <strong>{storeName}</strong> has been submitted for review. Our team will approve it within 24 hours.
            </div>
          )}
          <a href="/login" style={{ display: 'inline-block', marginTop: 24, background: '#6b1a32', color: '#f0e6d6', padding: '12px 28px', borderRadius: 12, fontWeight: 700, textDecoration: 'none', fontSize: '0.9rem' }}>
            Back to Login
          </a>
        </div>
      </div>
    )
  }

  return (
    <>
    {logoAdjustSrc && (
      <ImageAdjuster
        imageSrc={logoAdjustSrc}
        aspect={1}
        onDone={(blob, url) => {
          setLogoFile(new File([blob], 'logo.jpg', { type: 'image/jpeg' }))
          setLogoPreview(url)
          setLogoAdjustSrc(null)
        }}
        onCancel={() => setLogoAdjustSrc(null)}
      />
    )}
    <div style={{ minHeight: '100vh', background: '#ffffff', display: 'flex', flexDirection: 'column', ...F }}>
      <header style={{ padding: '16px 24px', borderBottom: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', gap: 10 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <div style={{ width: 32, height: 32, position: 'relative' }}>
            <Image src="/beetroot-icon.png" alt="LiveKaart" fill style={{ objectFit: 'contain' }} />
          </div>
          <span style={{ ...F, fontWeight: 800, fontSize: 22, color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
        </a>
      </header>

      <div style={{ flex: 1, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '32px 24px' }}>
        <div style={{ width: '100%', maxWidth: 520 }}>
          <h1 style={{ ...G, fontWeight: 700, fontSize: '1.8rem', color: '#2c1810', marginBottom: 6 }}>Create your account</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.9rem', marginBottom: 28, ...G, fontStyle: 'italic' }}>Free forever. No credit card needed.</p>

          {/* Account type */}
          <p style={{ fontWeight: 700, fontSize: '0.88rem', color: '#2c1810', marginBottom: 12 }}>I want to...</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 28 }}>
            {[
              { type: 'customer' as const, title: 'Shop and Compare', desc: 'Find the cheapest prices near me', color: '#6b1a32', bg: '#fdfaf6' },
              { type: 'owner' as const,    title: 'List My Store',    desc: 'Post prices and reach customers',  color: '#3d4e2a', bg: '#f0fdf4' },
            ].map(opt => (
              <button key={opt.type} onClick={() => setUserType(opt.type)}
                style={{ padding: '18px 14px', borderRadius: 16, border: `2px solid ${userType === opt.type ? opt.color : '#e8d9c3'}`, background: userType === opt.type ? opt.bg : '#fff', cursor: 'pointer', textAlign: 'center', transition: 'all 0.15s' }}>
                <p style={{ fontWeight: 700, fontSize: '0.88rem', color: '#2c1810', marginBottom: 3 }}>{opt.title}</p>
                <p style={{ fontSize: '0.72rem', color: '#8b6e58' }}>{opt.desc}</p>
                {userType === opt.type && (
                  <div style={{ marginTop: 8, display: 'inline-block', background: opt.color, color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 10px', borderRadius: 9999 }}>SELECTED</div>
                )}
              </button>
            ))}
          </div>

          {userType && (
            <form onSubmit={handleSignup} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* ---- Your account ---- */}
              <p style={{ fontWeight: 700, fontSize: '0.82rem', color: '#2c1810', marginBottom: -2 }}>Your account</p>

              <Field label="Full name">
                <input type="text" value={name} onChange={e => setName(e.target.value)} required
                  placeholder="Your full name" style={inp}
                  onFocus={e => (e.target.style.borderColor = focusColor)}
                  onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
                />
              </Field>

              <Field label="Phone number">
                <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} required
                  placeholder="+1 (703) 000-0000" style={inp}
                  onFocus={e => (e.target.style.borderColor = focusColor)}
                  onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
                />
              </Field>

              {/* Home address for customers only */}
              {userType === 'customer' && (
                <Field label="Home address" sublabel="— for deals and events near you">
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 90px', gap: 8 }}>
                    <input type="text" value={homeCity} onChange={e => setHomeCity(e.target.value)} placeholder="City"
                      style={{ ...inp }} onFocus={e => (e.target.style.borderColor = focusColor)} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                    <input type="text" value={homeState} onChange={e => setHomeState(e.target.value.toUpperCase().slice(0, 2))} placeholder="State"
                      style={{ ...inp, textAlign: 'center', letterSpacing: '0.05em' }} onFocus={e => (e.target.style.borderColor = focusColor)} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                    <input type="text" inputMode="numeric" value={homeZip} onChange={e => setHomeZip(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="ZIP"
                      style={{ ...inp, textAlign: 'center' }} onFocus={e => (e.target.style.borderColor = focusColor)} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                  </div>
                </Field>
              )}

              <Field label="Email address">
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                  placeholder="you@example.com" style={inp} />
              </Field>

              <Field label="Password">
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} required
                  placeholder="At least 8 characters" style={inp} />
              </Field>

              {/* ---- Store owner extra fields ---- */}
              {userType === 'owner' && (
                <>
                  <div style={{ height: 1, background: '#e8d9c3', margin: '4px 0' }} />
                  <p style={{ fontWeight: 700, fontSize: '0.82rem', color: '#3d4e2a' }}>About your store</p>

                  {/* Logo upload */}
                  <Field label="Store logo" sublabel="(optional)">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div
                        onClick={() => fileRef.current?.click()}
                        style={{ width: 72, height: 72, borderRadius: 12, border: '2px dashed #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', overflow: 'hidden', flexShrink: 0, background: '#fdfaf6' }}>
                        {logoPreview
                          ? <img src={logoPreview} alt="logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          : <svg width="24" height="24" fill="none" stroke="#c9a89a" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>
                        }
                      </div>
                      <div>
                        <button type="button" onClick={() => fileRef.current?.click()}
                          style={{ padding: '8px 16px', background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 8, fontSize: '0.82rem', fontWeight: 600, color: '#2c1810', cursor: 'pointer' }}>
                          {logoPreview ? 'Change logo' : 'Upload logo'}
                        </button>
                        <p style={{ fontSize: '0.7rem', color: '#8b6e58', marginTop: 4 }}>PNG, JPG up to 5 MB</p>
                        {logoFile && <p style={{ fontSize: '0.7rem', color: '#3d4e2a', marginTop: 2 }}>{logoFile.name}</p>}
                      </div>
                    </div>
                    <input ref={fileRef} type="file" accept="image/*" onChange={onLogo} style={{ display: 'none' }} />
                  </Field>

                  <Field label="Store name">
                    <input type="text" value={storeName} onChange={e => setStoreName(e.target.value)} required
                      placeholder="e.g. Patel Brothers, India Bazaar"
                      style={inp} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                  </Field>

                  <Field label="Business type">
                    <select value={storeType} onChange={e => setStoreType(e.target.value)} required
                      style={{ ...inp, color: storeType ? '#2c1810' : '#9b8070', background: '#fff', cursor: 'pointer' }}>
                      <option value="" disabled>Select business type...</option>
                      {STORE_TYPES.map(t => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Street address">
                    <input type="text" value={storeAddress} onChange={e => setStoreAddress(e.target.value)} required
                      placeholder="e.g. 2421 Centreville Rd"
                      style={inp} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                  </Field>

                  <Field label="City, State, ZIP">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 90px', gap: 8 }}>
                      <input type="text" value={storeCity} onChange={e => setStoreCity(e.target.value)} required placeholder="City"
                        style={inp} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                      <input type="text" value={storeState} onChange={e => setStoreState(e.target.value.toUpperCase().slice(0, 2))} placeholder="State"
                        style={{ ...inp, textAlign: 'center', letterSpacing: '0.05em' }} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                      <input type="text" inputMode="numeric" value={storeZip} onChange={e => setStoreZip(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="ZIP"
                        style={{ ...inp, textAlign: 'center' }} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                    </div>
                  </Field>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <Field label="Store phone" sublabel="(optional)">
                      <input type="tel" value={storePhone} onChange={e => setStorePhone(e.target.value)}
                        placeholder="+1 (703) 000-0000"
                        style={inp} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                    </Field>
                    <Field label="Website" sublabel="(optional)">
                      <input type="url" value={storeWebsite} onChange={e => setStoreWebsite(e.target.value)}
                        placeholder="https://yourstore.com"
                        style={inp} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                    </Field>
                  </div>

                  <Field label="Coordinates" sublabel="— helps customers find your store on map">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'flex-end' }}>
                      <div>
                        <p style={{ fontSize: '0.7rem', color: '#8b6e58', marginBottom: 4 }}>Latitude</p>
                        <input type="text" inputMode="decimal" value={storeLat} onChange={e => setStoreLat(e.target.value)}
                          placeholder="38.8462"
                          style={inp} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                      </div>
                      <div>
                        <p style={{ fontSize: '0.7rem', color: '#8b6e58', marginBottom: 4 }}>Longitude</p>
                        <input type="text" inputMode="decimal" value={storeLng} onChange={e => setStoreLng(e.target.value)}
                          placeholder="-77.3064"
                          style={inp} onFocus={e => (e.target.style.borderColor = '#3d4e2a')} onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                      </div>
                      <button type="button" onClick={autoFillCoords} disabled={geocoding}
                        style={{ padding: '12px 14px', background: geocoding ? '#e8d9c3' : '#3d4e2a', color: geocoding ? '#8b6e58' : '#f0fdf4', border: 'none', borderRadius: 10, fontSize: '0.78rem', fontWeight: 700, cursor: geocoding ? 'wait' : 'pointer', whiteSpace: 'nowrap', height: 46, alignSelf: 'flex-end' }}>
                        {geocoding ? 'Finding...' : 'Auto-fill'}
                      </button>
                    </div>
                    <p style={{ fontSize: '0.7rem', color: '#8b6e58', marginTop: 4 }}>Click Auto-fill to geocode from your address, or enter manually.</p>
                  </Field>

                  <div style={{ background: '#f0fdf4', border: '1px solid #d1fae5', borderRadius: 10, padding: '10px 12px', fontSize: '0.78rem', color: '#3d4e2a' }}>
                    100% free to list. No commission. Our team reviews applications within 24 hours.
                  </div>
                </>
              )}

              {error === 'ALREADY_EXISTS' ? (
                <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 10, padding: '14px 16px', fontSize: '0.85rem', color: '#92400e' }}>
                  <p style={{ fontWeight: 700, marginBottom: 6 }}>Account already exists</p>
                  <p style={{ marginBottom: 10 }}>An account with <strong>{email}</strong> is already registered.</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <a href="/login" style={{ background: '#6b1a32', color: '#f0e6d6', padding: '8px 18px', borderRadius: 8, fontWeight: 700, fontSize: '0.82rem', textDecoration: 'none' }}>Log in instead</a>
                    <a href="/forgot-password" style={{ background: 'transparent', color: '#6b1a32', padding: '8px 18px', borderRadius: 8, fontWeight: 700, fontSize: '0.82rem', textDecoration: 'none', border: '1.5px solid #6b1a32' }}>Forgot password?</a>
                  </div>
                </div>
              ) : error ? (
                <div style={{ background: '#fff0f0', border: '1px solid #fca5a5', borderRadius: 8, padding: '10px 12px', fontSize: '0.82rem', color: '#dc2626' }}>
                  {error}
                </div>
              ) : null}

              <button type="submit" disabled={loading}
                style={{ background: userType === 'owner' ? '#3d4e2a' : '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, padding: '14px', fontWeight: 700, fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1, marginTop: 4 }}>
                {loading ? (userType === 'owner' ? 'Submitting application...' : 'Creating account...') : userType === 'owner' ? 'Submit Store Application' : 'Create Shopper Account'}
              </button>

              <p style={{ fontSize: '0.72rem', color: '#8b6e58', textAlign: 'center' }}>
                By signing up you agree to our{' '}
                <a href="/terms" style={{ color: '#6b1a32' }}>Terms</a> and{' '}
                <a href="/privacy" style={{ color: '#6b1a32' }}>Privacy Policy</a>
              </p>
            </form>
          )}

          <p style={{ textAlign: 'center', marginTop: 20, fontSize: '0.85rem', color: '#8b6e58' }}>
            Already have an account?{' '}
            <a href="/login" style={{ color: '#6b1a32', fontWeight: 700, textDecoration: 'none' }}>Log in</a>
          </p>
        </div>
      </div>
    </div>
    </>
  )
}
