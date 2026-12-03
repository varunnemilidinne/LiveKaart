'use client'
import { useState } from 'react'
import Image from 'next/image'
import { supabase } from '@/app/lib/supabase'

// Admin sign-in: a personal LiveKaart account with the admin role, plus the authenticator-app code
// when two-factor is set up. The page stores only the short-lived Supabase session token.
export default function AdminLogin() {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode]         = useState('')
  const [step, setStep]         = useState<'signin' | 'mfa'>('signin')
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)

  const finish = async () => {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { setStep('mfa'); return }
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token ?? ''
    const res = await fetch('/api/admin/auth', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
    const ok = res.ok && (await res.json()).authed
    if (!ok) {
      await supabase.auth.signOut()
      setStep('signin')
      setError('This account does not have admin access.')
      return
    }
    localStorage.setItem('lk_admin_token', token)
    window.location.replace('/admin/deals')
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      if (step === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) { setError('Incorrect email or password.'); return }
      } else {
        const { data } = await supabase.auth.mfa.listFactors()
        const f = data?.totp?.[0]
        if (!f) { setError('No authenticator app is set up on this account.'); return }
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code })
        if (error) { setError('That code did not work. Try the newest one.'); return }
      }
      await finish()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#0f0609', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <div style={{ width: '100%', maxWidth: 380, padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 40, justifyContent: 'center' }}>
          <Image src="/beetroot-icon.png" alt="LiveKaart" width={36} height={36} style={{ objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: 22, color: '#f0e6d6', letterSpacing: '-0.03em' }}>LiveKaart</span>
          <span style={{ background: '#6b1a32', color: '#f0e6d6', fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 6, letterSpacing: '0.08em' }}>ADMIN</span>
        </div>

        <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 16, padding: 32 }}>
          <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.3rem', marginBottom: 6 }}>Admin Portal</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.85rem', marginBottom: 28 }}>{step === 'signin' ? 'Sign in with your personal admin account' : 'Enter the 6-digit code from your authenticator app'}</p>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {step === 'signin' ? (<>
              <div>
                <label htmlFor="admin-email" style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>Email</label>
                <input id="admin-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoFocus autoComplete="email"
                  style={{ width: '100%', padding: '12px 14px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 10, color: '#f0e6d6', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label htmlFor="admin-password" style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>Password</label>
                <input id="admin-password" type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password"
                  style={{ width: '100%', padding: '12px 14px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 10, color: '#f0e6d6', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
              </div>
            </>) : (
              <div>
                <label htmlFor="admin-code" style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>Authenticator code</label>
                <input id="admin-code" inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} required autoFocus autoComplete="one-time-code"
                  style={{ width: '100%', padding: '12px 14px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 10, color: '#f0e6d6', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
              </div>
            )}

            {error && (
              <div style={{ background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 8, padding: '10px 12px', color: '#fca5a5', fontSize: '0.82rem' }}>
                {error}
              </div>
            )}

            <button type="submit" disabled={loading}
              style={{ background: loading ? '#4a1222' : '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 10, padding: '13px', fontWeight: 700, fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer' }}>
              {loading ? 'Checking…' : step === 'signin' ? 'Sign in' : 'Verify'}
            </button>
          </form>
        </div>

        <p style={{ textAlign: 'center', marginTop: 20, color: '#5c3d2e', fontSize: '0.78rem' }}>
          <a href="/" style={{ color: '#8b6e58', textDecoration: 'none' }}>← Back to LiveKaart</a>
        </p>
      </div>
    </div>
  )
}
