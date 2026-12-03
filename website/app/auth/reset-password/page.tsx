'use client'
import { useState, useEffect } from 'react'
import Image from 'next/image'
import { supabase } from '../../lib/supabase'

const F: React.CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const G: React.CSSProperties = { fontFamily: 'Georgia, serif' }
const IN: React.CSSProperties = {
  width: '100%', padding: '12px 14px', border: '1.5px solid #e8d9c3',
  borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box', color: '#2c1810',
}

export default function ResetPasswordPage() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'done' | 'error'>('loading')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Supabase reset links come in three possible shapes depending on the
    // project's auth flow. Handle all of them so a valid link never falsely
    // reads as "expired".
    async function resolve() {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
      const query = new URLSearchParams(window.location.search)

      // 1. PKCE flow: ?code=...
      const code = query.get('code')
      if (code) {
        const { error: err } = await supabase.auth.exchangeCodeForSession(code)
        setStatus(err ? 'error' : 'ready')
        return
      }

      // 2. token_hash flow: ?token_hash=...&type=recovery (survives email scanners)
      const tokenHash = query.get('token_hash') || hash.get('token_hash')
      const qType = query.get('type') || hash.get('type')
      if (tokenHash && qType) {
        const { error: err } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: qType as any })
        setStatus(err ? 'error' : 'ready')
        return
      }

      // 3. Implicit flow: #access_token=...&refresh_token=...
      const accessToken = hash.get('access_token')
      const refreshToken = hash.get('refresh_token')
      if (accessToken && refreshToken) {
        const { error: err } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
        setStatus(err ? 'error' : 'ready')
        return
      }

      // 4. Already have a live recovery session (e.g. link consumed by a scanner
      // but Supabase set the session anyway)
      const { data } = await supabase.auth.getSession()
      setStatus(data.session ? 'ready' : 'error')
    }
    resolve()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return }
    if (password !== confirm) { setError('Passwords do not match.'); return }
    setLoading(true)
    setError('')
    const { error: err } = await supabase.auth.updateUser({ password })
    if (err) { setError(err.message); setLoading(false); return }
    await supabase.auth.signOut()
    setStatus('done')
    setLoading(false)
  }

  const strength = password.length === 0 ? 0 : password.length < 8 ? 1 : password.length < 12 ? 2 : password.match(/[A-Z]/) && password.match(/[0-9]/) ? 4 : 3
  const strengthColor = ['#e8d9c3', '#dc2626', '#f59e0b', '#16a34a', '#16a34a'][strength]
  const strengthLabel = ['', 'Too short', 'Weak', 'Good', 'Strong'][strength]

  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', display: 'flex', flexDirection: 'column', ...F }}>
      <header style={{ padding: '16px 24px', borderBottom: '1px solid #e8d9c3', background: '#fff', display: 'flex', alignItems: 'center', gap: 10 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <div style={{ width: 32, height: 32, position: 'relative' }}>
            <Image src="/beetroot-icon.png" alt="LiveKaart" fill style={{ objectFit: 'contain' }} />
          </div>
          <span style={{ fontWeight: 800, fontSize: 22, color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
        </a>
      </header>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 24px' }}>
        <div style={{ width: '100%', maxWidth: 440 }}>

          {/* Loading */}
          {status === 'loading' && (
            <div style={{ textAlign: 'center' }}>
              <div style={{ width: 48, height: 48, border: '3px solid #e8d9c3', borderTop: '3px solid #6b1a32', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 20px' }} />
              <p style={{ color: '#8b6e58', ...G }}>Verifying your reset link...</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
            </div>
          )}

          {/* Invalid / expired */}
          {status === 'error' && (
            <div style={{ textAlign: 'center', background: '#fff', borderRadius: 24, padding: '48px 40px', boxShadow: '0 4px 32px rgba(44,24,16,0.08)', border: '1px solid #fca5a5' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#fff0f0', border: '2px solid #fca5a5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
              </div>
              <h1 style={{ ...G, fontWeight: 700, fontSize: '1.6rem', color: '#2c1810', marginBottom: 10 }}>Link expired</h1>
              <p style={{ color: '#8b6e58', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 28 }}>
                This password reset link has expired or already been used. Reset links are valid for 1 hour.
              </p>
              <a href="/forgot-password" style={{ display: 'inline-block', background: '#6b1a32', color: '#f0e6d6', padding: '13px 28px', borderRadius: 12, fontWeight: 700, fontSize: '0.92rem', textDecoration: 'none', marginBottom: 12 }}>
                Request a new link
              </a>
              <br />
              <a href="/login" style={{ fontSize: '0.85rem', color: '#8b6e58', textDecoration: 'none' }}>Back to sign in</a>
            </div>
          )}

          {/* Set new password */}
          {status === 'ready' && (
            <div style={{ background: '#fff', borderRadius: 24, padding: '40px', boxShadow: '0 4px 32px rgba(44,24,16,0.08)', border: '1px solid #e8d9c3' }}>
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#6b1a32" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>
              <h1 style={{ ...G, fontWeight: 700, fontSize: '1.75rem', color: '#2c1810', marginBottom: 6 }}>Set new password</h1>
              <p style={{ color: '#8b6e58', fontSize: '0.9rem', marginBottom: 28 }}>Choose a strong password for your account.</p>

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>New password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      required
                      placeholder="At least 8 characters"
                      style={{ ...IN, paddingRight: 52 }}
                      onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                      onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
                    />
                    <button type="button" onClick={() => setShowPw(p => !p)}
                      style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#8b6e58', fontSize: '0.8rem', fontWeight: 600 }}>
                      {showPw ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {password.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                        {[1, 2, 3, 4].map(i => (
                          <div key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i <= strength ? strengthColor : '#e8d9c3', transition: 'background 0.2s' }} />
                        ))}
                      </div>
                      <p style={{ fontSize: '0.75rem', color: strengthColor, fontWeight: 600, margin: 0 }}>{strengthLabel}</p>
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>Confirm password</label>
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    required
                    placeholder="Re-enter your new password"
                    style={{ ...IN, borderColor: confirm && confirm !== password ? '#dc2626' : '#e8d9c3' }}
                    onFocus={e => (e.target.style.borderColor = confirm && confirm !== password ? '#dc2626' : '#6b1a32')}
                    onBlur={e => (e.target.style.borderColor = confirm && confirm !== password ? '#dc2626' : '#e8d9c3')}
                  />
                  {confirm && confirm !== password && (
                    <p style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: 4, fontWeight: 500 }}>Passwords do not match</p>
                  )}
                </div>

                {error && (
                  <div style={{ background: '#fff0f0', border: '1px solid #fca5a5', borderRadius: 8, padding: '10px 12px', fontSize: '0.82rem', color: '#dc2626' }}>{error}</div>
                )}

                <button type="submit" disabled={loading || password.length < 8 || password !== confirm}
                  style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, padding: '14px', fontWeight: 700, fontSize: '0.95rem', cursor: (loading || password.length < 8 || password !== confirm) ? 'not-allowed' : 'pointer', opacity: (loading || password.length < 8 || password !== confirm) ? 0.6 : 1, transition: 'opacity 0.15s' }}>
                  {loading ? 'Updating...' : 'Update password'}
                </button>
              </form>
            </div>
          )}

          {/* Success */}
          {status === 'done' && (
            <div style={{ textAlign: 'center', background: '#fff', borderRadius: 24, padding: '48px 40px', boxShadow: '0 4px 32px rgba(44,24,16,0.08)', border: '1px solid #e8d9c3' }}>
              <div style={{ width: 80, height: 80, borderRadius: '50%', background: '#f0fdf4', border: '2px solid #d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </div>
              <h1 style={{ ...G, fontWeight: 700, fontSize: '1.75rem', color: '#2c1810', marginBottom: 10 }}>Password updated</h1>
              <p style={{ color: '#8b6e58', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: 32 }}>
                Your password has been changed. Open the LiveKaart app and sign in with your new password.
              </p>
              <a href="livekaart://auth/login" style={{ display: 'block', background: '#6b1a32', color: '#f0e6d6', padding: '14px 28px', borderRadius: 12, fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none', marginBottom: 10 }}>
                Open LiveKaart app
              </a>
              <a href="/login" style={{ display: 'block', color: '#8b6e58', padding: '10px', fontSize: '0.85rem', textDecoration: 'none' }}>
                Sign in on web instead
              </a>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
