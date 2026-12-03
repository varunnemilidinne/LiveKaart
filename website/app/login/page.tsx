'use client'
import { useState } from 'react'
import Image from 'next/image'
import { supabase } from '../lib/supabase'

const F = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const G = { fontFamily: 'Georgia, serif' }

export default function LoginPage() {
  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)
  const [needsConfirm, setNeedsConfirm] = useState(false)
  const [resendStatus, setResendStatus] = useState('')

  // Passwordless "sign in with a code" flow
  const [codeMode, setCodeMode] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [code,     setCode]     = useState('')

  const finishLogin = (user: any) => {
    const role = user?.user_metadata?.role
    window.location.href = role === 'owner' ? '/store-portal' : '/'
  }

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) { setError('Enter your email first.'); return }
    setLoading(true); setError('')
    const { error: err } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } })
    setLoading(false)
    if (err) {
      const m = err.message.toLowerCase()
      setError(m.includes('not found') || m.includes('no user') ? `No account found for ${email.trim()}. Sign up first.` : err.message)
      return
    }
    setCodeSent(true)
  }

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault()
    if (code.trim().length !== 6) { setError('Enter the 6-digit code.'); return }
    setLoading(true); setError('')
    const { data, error: err } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    setLoading(false)
    if (err) { setError('Wrong or expired code. Try again or resend.'); return }
    finishLogin(data.user)
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError(''); setNeedsConfirm(false); setResendStatus('')

    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password })
    if (authError) {
      if (authError.message.toLowerCase().includes('invalid login credentials')) {
        // Tell the user which part is wrong: unknown email vs bad password
        let exists = true
        try {
          const r = await fetch(`https://api.livekaart.com/users/exists?email=${encodeURIComponent(email.trim())}`)
          if (r.ok) exists = (await r.json()).exists
        } catch {}
        setError(exists
          ? 'Wrong password. Try again, or use "Forgot password" below.'
          : `No account found for ${email.trim()}. Check the email or sign up for a new account.`)
      } else if (authError.message.toLowerCase().includes('not confirmed')) {
        setNeedsConfirm(true)
        setError('Your email has not been confirmed yet. Click the link in your confirmation email, or resend it below.')
      } else {
        setError(authError.message)
      }
      setLoading(false); return
    }

    const role = data.user?.user_metadata?.role
    window.location.href = role === 'owner' ? '/store-portal' : '/'
  }

  const handleResend = async () => {
    setResendStatus('Sending...')
    const { error: resendErr } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: 'https://livekaart.com/auth/confirmed' },
    })
    setResendStatus(resendErr ? resendErr.message : `Confirmation link sent to ${email}. Check spam if you don't see it.`)
  }

  return (
    <div style={{ minHeight: '100vh', background: '#ffffff', display: 'flex', flexDirection: 'column', ...F }}>
      <header style={{ padding: '16px 24px', borderBottom: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', gap: 10 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <div style={{ width: 32, height: 32, position: 'relative' }}>
            <Image src="/beetroot-icon.png" alt="LiveKaart" fill style={{ objectFit: 'contain' }} />
          </div>
          <span style={{ ...F, fontWeight: 800, fontSize: 22, color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
        </a>
      </header>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
        <div style={{ width: '100%', maxWidth: 420 }}>
          <h1 style={{ ...G, fontWeight: 700, fontSize: '1.8rem', color: '#2c1810', marginBottom: 6 }}>Welcome back</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.9rem', marginBottom: 32, ...G, fontStyle: 'italic' }}>Sign in to your LiveKaart account</p>

          <form onSubmit={codeMode ? (codeSent ? verifyCode : sendCode) : handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>Email address</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} required disabled={codeMode && codeSent}
                placeholder="you@example.com"
                style={{ width: '100%', padding: '12px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', color: '#2c1810', outline: 'none', boxSizing: 'border-box' }}
                onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
              />
            </div>

            {!codeMode && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#2c1810' }}>Password</label>
                  <a href="/forgot-password" style={{ fontSize: '0.78rem', color: '#6b1a32', textDecoration: 'none' }}>Forgot password?</a>
                </div>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} required
                  placeholder="••••••••"
                  style={{ width: '100%', padding: '12px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '0.9rem', color: '#2c1810', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                  onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
                />
              </div>
            )}

            {codeMode && codeSent && (
              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>6-digit code sent to {email}</label>
                <input inputMode="numeric" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required
                  placeholder="000000" maxLength={6}
                  style={{ width: '100%', padding: '12px 14px', border: '1.5px solid #e8d9c3', borderRadius: 10, fontSize: '1.3rem', letterSpacing: '8px', textAlign: 'center', color: '#2c1810', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                  onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
                />
                <button type="button" onClick={() => { setCodeSent(false); setCode('') }} style={{ background: 'none', border: 'none', padding: '6px 0 0', color: '#6b1a32', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}>Use a different email / resend</button>
              </div>
            )}

            {error && (
              <div style={{ background: '#fff0f0', border: '1px solid #fca5a5', borderRadius: 8, padding: '10px 12px', fontSize: '0.82rem', color: '#dc2626' }}>
                {error}
                {needsConfirm && (
                  <div style={{ marginTop: 8 }}>
                    <button type="button" onClick={handleResend}
                      style={{ background: 'none', border: 'none', padding: 0, color: '#6b1a32', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', textDecoration: 'underline' }}>
                      Resend confirmation email
                    </button>
                    {resendStatus && <div style={{ marginTop: 6, color: '#3d4e2a' }}>{resendStatus}</div>}
                  </div>
                )}
              </div>
            )}

            <button type="submit" disabled={loading}
              style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, padding: '14px', fontWeight: 700, fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1, marginTop: 4 }}>
              {loading ? 'Please wait...' : codeMode ? (codeSent ? 'Verify & sign in' : 'Email me a code') : 'Sign in'}
            </button>

            <button type="button" onClick={() => { setCodeMode(!codeMode); setCodeSent(false); setCode(''); setError('') }}
              style={{ background: 'none', border: 'none', color: '#6b1a32', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', marginTop: 2 }}>
              {codeMode ? '← Sign in with password' : 'Sign in with a code instead →'}
            </button>
          </form>

          <p style={{ textAlign: 'center', marginTop: 24, fontSize: '0.85rem', color: '#8b6e58' }}>
            Don't have an account?{' '}
            <a href="/signup" style={{ color: '#6b1a32', fontWeight: 700, textDecoration: 'none' }}>Sign up free</a>
          </p>
        </div>
      </div>
    </div>
  )
}
