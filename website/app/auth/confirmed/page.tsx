'use client'
import { useEffect, useState } from 'react'
import Image from 'next/image'
import { supabase } from '../../lib/supabase'

export default function ConfirmedPage() {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [resendEmail, setResendEmail] = useState('')
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')

  async function handleResend() {
    if (!resendEmail.includes('@')) { setResendState('failed'); return }
    setResendState('sending')
    const { error } = await supabase.auth.resend({ type: 'signup', email: resendEmail })
    setResendState(error ? 'failed' : 'sent')
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const session = data.session
      const hash    = window.location.hash
      if (!session && !hash.includes('access_token')) { setStatus('error'); return }

      // Store owners: auto-create business record then send to their portal
      const role = session?.user?.user_metadata?.role
      if (role === 'owner' && session) {
        try {
          const meta = session.user.user_metadata
          await fetch('https://api.livekaart.com/businesses/apply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ name: meta.store_name || 'My Store', address: meta.store_address || '', city: meta.city || '' }),
          })
        } catch { /* business may already exist */ }
        window.location.href = '/store-portal'
        return
      }

      setStatus('success')
    })
  }, [])

  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', display: 'flex', flexDirection: 'column', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {/* Header */}
      <header style={{ padding: '16px 24px', borderBottom: '1px solid #e8d9c3', background: '#fff', display: 'flex', alignItems: 'center', gap: 10 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <Image src="/beetroot-icon.png" alt="LiveKaart" width={32} height={32} style={{ objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: 22, color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
        </a>
      </header>

      {/* Content */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        {status === 'loading' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ width: 48, height: 48, border: '3px solid #e8d9c3', borderTop: '3px solid #6b1a32', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 20px' }} />
            <p style={{ color: '#8b6e58', fontFamily: 'Georgia, serif' }}>Verifying your email...</p>
            <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
          </div>
        )}

        {status === 'success' && (
          <div style={{ textAlign: 'center', maxWidth: 440, background: '#fff', borderRadius: 24, padding: '48px 40px', boxShadow: '0 4px 32px rgba(44,24,16,0.08)', border: '1px solid #e8d9c3' }}>
            {/* Success icon */}
            <div style={{ width: 80, height: 80, borderRadius: '50%', background: '#f0fdf4', border: '2px solid #d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </div>

            <h1 style={{ fontFamily: 'Georgia, serif', fontWeight: 700, fontSize: '1.75rem', color: '#2c1810', marginBottom: 10 }}>
              Email confirmed!
            </h1>
            <p style={{ color: '#8b6e58', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: 32, fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
              Your LiveKaart account is active. Start comparing grocery prices at local South Asian stores.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <a href="/" style={{ display: 'block', background: '#6b1a32', color: '#f0e6d6', padding: '14px 28px', borderRadius: 12, fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none' }}>
                Start exploring stores
              </a>
              <a href="/login" style={{ display: 'block', background: 'transparent', color: '#6b1a32', padding: '12px 28px', borderRadius: 12, fontWeight: 600, fontSize: '0.88rem', textDecoration: 'none', border: '1.5px solid #e8d9c3' }}>
                Sign in to your account
              </a>
            </div>

            {/* Trust badges */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 20, marginTop: 28, paddingTop: 24, borderTop: '1px solid #f0e6d6' }}>
              {['20+ stores', '1,000+ prices', 'Free forever'].map(t => (
                <span key={t} style={{ fontSize: '0.72rem', color: '#8b6e58', fontWeight: 600 }}>✓ {t}</span>
              ))}
            </div>
          </div>
        )}

        {status === 'error' && (
          <div style={{ textAlign: 'center', maxWidth: 440, background: '#fff', borderRadius: 24, padding: '48px 40px', boxShadow: '0 4px 32px rgba(44,24,16,0.08)', border: '1px solid #e8d9c3' }}>
            <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#f0fdf4', border: '2px solid #d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </div>
            <h1 style={{ fontFamily: 'Georgia, serif', fontWeight: 700, fontSize: '1.6rem', color: '#2c1810', marginBottom: 10 }}>
              You may already be verified
            </h1>
            <p style={{ color: '#8b6e58', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 28 }}>
              This link was already used, often by your email app checking it for safety. In most cases your
              account is confirmed and ready. Try logging in first.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <a href="/login" style={{ display: 'block', background: '#6b1a32', color: '#f0e6d6', padding: '14px 28px', borderRadius: 12, fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none' }}>
                Log in
              </a>
              {resendState !== 'sent' ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <input
                    type="email"
                    placeholder="you@email.com"
                    value={resendEmail}
                    onChange={e => { setResendEmail(e.target.value); if (resendState === 'failed') setResendState('idle') }}
                    style={{ flex: 1, padding: '11px 14px', borderRadius: 12, border: resendState === 'failed' ? '1.5px solid #fca5a5' : '1.5px solid #e8d9c3', fontSize: '0.88rem', color: '#2c1810', outline: 'none' }}
                  />
                  <button
                    onClick={handleResend}
                    disabled={resendState === 'sending'}
                    style={{ background: 'transparent', color: '#6b1a32', padding: '11px 16px', borderRadius: 12, fontWeight: 600, fontSize: '0.85rem', border: '1.5px solid #e8d9c3', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    {resendState === 'sending' ? 'Sending...' : 'Resend email'}
                  </button>
                </div>
              ) : (
                <p style={{ color: '#16a34a', fontSize: '0.88rem', fontWeight: 600, margin: '6px 0 0' }}>
                  Verification email sent. Check your inbox.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
