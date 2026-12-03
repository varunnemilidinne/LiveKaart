'use client'
import { useState, useEffect } from 'react'
import Image from 'next/image'
import { supabase } from '../lib/supabase'

const F = { fontFamily: 'Georgia, serif' }
const S = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

export default function ProfilePage() {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [street, setStreet] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [zip, setZip] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { window.location.href = '/login'; return }
      setUser(session.user)
      setName(session.user.user_metadata?.name || '')
      setPhone(session.user.user_metadata?.phone || '')
      setStreet(session.user.user_metadata?.home_street || '')
      setCity(session.user.user_metadata?.home_city || '')
      setState(session.user.user_metadata?.home_state || '')
      setZip(session.user.user_metadata?.home_zip || '')
      setLoading(false)
    })
    supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) { window.location.href = '/login' }
    })
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.auth.updateUser({ data: { name, phone, home_street: street, home_city: city, home_state: state, home_zip: zip } })
    if (!error) setSaved(true)
    setSaving(false)
    setTimeout(() => setSaved(false), 3000)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    window.location.href = '/'
  }

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 40, height: 40, border: '3px solid #e8d9c3', borderTop: '3px solid #6b1a32', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    )
  }

  const role = user?.user_metadata?.role || 'user'
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase() || user?.email?.[0]?.toUpperCase() || '?'

  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', ...S }}>
      {/* Header */}
      <header style={{ background: '#fff', borderBottom: '1px solid #e8d9c3', padding: '0 24px', height: 58, display: 'flex', alignItems: 'center', gap: 14 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <Image src="/beetroot-icon.png" alt="LiveKaart" width={30} height={30} style={{ objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: 20, color: '#2c1810', letterSpacing: '-0.03em', ...F }}>LiveKaart</span>
        </a>
        <div style={{ flex: 1 }} />
        <a href="/" style={{ fontSize: '0.82rem', color: '#6b1a32', fontWeight: 600, textDecoration: 'none' }}>Back to home</a>
      </header>

      <div style={{ maxWidth: 560, margin: '0 auto', padding: '32px 20px' }}>

        {/* Avatar + name */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 32 }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#6b1a32', color: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 700, ...F, flexShrink: 0 }}>
            {initials}
          </div>
          <div>
            <h1 style={{ ...F, fontWeight: 700, fontSize: '1.3rem', color: '#2c1810', margin: 0 }}>{name || 'Your Account'}</h1>
            <p style={{ color: '#8b6e58', fontSize: '0.82rem', margin: '3px 0 0' }}>{user?.email}</p>
            {role === 'owner' && (
              <span style={{ display: 'inline-block', marginTop: 4, background: '#fff3ee', color: '#6b1a32', fontSize: '0.7rem', fontWeight: 700, padding: '2px 10px', borderRadius: 9999, border: '1px solid #e8d9c3' }}>
                Store Owner
              </span>
            )}
          </div>
        </div>

        {/* Store owner quick link */}
        {role === 'owner' && (
          <a href="/store-portal" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', background: '#fff3ee', border: '1.5px solid #e8d9c3', borderRadius: 14, marginBottom: 24, textDecoration: 'none' }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: '#6b1a32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="18" height="18" fill="none" stroke="#f0e6d6" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" strokeLinecap="round" strokeLinejoin="round"/><polyline points="9 22 9 12 15 12 15 22" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <div>
              <p style={{ fontWeight: 700, fontSize: '0.88rem', color: '#2c1810', margin: 0 }}>My Store Dashboard</p>
              <p style={{ fontSize: '0.75rem', color: '#8b6e58', margin: '2px 0 0' }}>Post deals, manage products, view analytics</p>
            </div>
            <svg style={{ marginLeft: 'auto' }} width="16" height="16" fill="none" stroke="#8b6e58" strokeWidth="2" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6" strokeLinecap="round"/></svg>
          </a>
        )}

        {/* Edit profile form */}
        <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 16, padding: 24, marginBottom: 20 }}>
          <h2 style={{ ...F, fontWeight: 700, fontSize: '1rem', color: '#2c1810', marginBottom: 20 }}>Profile details</h2>
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.8rem', color: '#2c1810', marginBottom: 6 }}>Full name</label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                style={{ width: '100%', padding: '11px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }}
                onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.8rem', color: '#2c1810', marginBottom: 6 }}>Phone number</label>
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                style={{ width: '100%', padding: '11px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }}
                onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.8rem', color: '#2c1810', marginBottom: 6 }}>Home address <span style={{ fontWeight: 400, color: '#8b6e58' }}>— for deals near you</span></label>
              <input type="text" value={street} onChange={e => setStreet(e.target.value)} placeholder="Street address"
                style={{ width: '100%', padding: '11px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box', marginBottom: 8 }}
                onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 96px', gap: 8 }}>
                <input type="text" value={city} onChange={e => setCity(e.target.value)} placeholder="City"
                  style={{ padding: '11px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' as const }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                  onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                <input type="text" value={state} onChange={e => setState(e.target.value.toUpperCase().slice(0, 2))} placeholder="State"
                  style={{ padding: '11px 10px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' as const, textAlign: 'center', letterSpacing: '0.05em' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                  onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
                <input type="text" inputMode="numeric" value={zip} onChange={e => setZip(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="ZIP"
                  style={{ padding: '11px 10px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' as const, textAlign: 'center' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                  onBlur={e => (e.target.style.borderColor = '#e8d9c3')} />
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.8rem', color: '#2c1810', marginBottom: 6 }}>Email address</label>
              <input
                type="email"
                value={user?.email || ''}
                disabled
                style={{ width: '100%', padding: '11px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', background: '#fafaf8', color: '#8b6e58', boxSizing: 'border-box' }}
              />
              <p style={{ fontSize: '0.72rem', color: '#8b6e58', marginTop: 4 }}>Email cannot be changed</p>
            </div>
            <button
              type="submit"
              disabled={saving}
              style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 10, padding: '12px', fontWeight: 700, fontSize: '0.9rem', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}>
              {saving ? 'Saving...' : saved ? 'Saved!' : 'Save changes'}
            </button>
          </form>
        </div>

        {/* Sign out */}
        <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 16, padding: 24 }}>
          <h2 style={{ ...F, fontWeight: 700, fontSize: '1rem', color: '#2c1810', marginBottom: 16 }}>Account</h2>
          <button
            onClick={handleSignOut}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderRadius: 10, border: '1.5px solid #e8d9c3', background: 'transparent', cursor: 'pointer', color: '#8b6e58', fontSize: '0.85rem', fontWeight: 600 }}>
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round"/></svg>
            Sign out
          </button>
        </div>

      </div>
    </div>
  )
}
