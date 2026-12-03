'use client'
import { useState, useRef } from 'react'
import Image from 'next/image'
import { supabase } from '../lib/supabase'

const F = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const G = { fontFamily: 'Georgia, serif' }

const IN: React.CSSProperties = {
  width: '100%', padding: '12px 14px', border: '1.5px solid #e8d9c3',
  borderRadius: 10, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box', color: '#2c1810',
}

type Step = 'email' | 'otp' | 'password' | 'done'

export default function ForgotPasswordPage() {
  const [step,     setStep]     = useState<Step>('email')
  const [email,    setEmail]    = useState('')
  const [digits,   setDigits]   = useState(['', '', '', '', '', ''])
  const [password, setPassword] = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState('')
  const [showPw,   setShowPw]   = useState(false)
  const inputRefs  = useRef<(HTMLInputElement | null)[]>([])

  // ── Step 1: send OTP ────────────────────────────────────────────────────────
  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError('')
    const { error: err } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    })
    if (err) {
      const msg = err.message.toLowerCase()
      if (msg.includes('not found') || msg.includes('no user') || msg.includes('invalid login')) {
        setError('No account found with this email. Please check the address or sign up.')
      } else {
        setError(err.message)
      }
      setLoading(false); return
    }
    setStep('otp'); setLoading(false)
  }

  // ── Step 2: verify OTP ──────────────────────────────────────────────────────
  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    const token = digits.join('')
    if (token.length !== 6) { setError('Please enter the full 6-digit code.'); return }
    setLoading(true); setError('')
    const { error: err } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
    if (err) {
      setError(err.message)
      setLoading(false); return
    }
    setStep('password'); setLoading(false)
  }

  // ── Step 3: update password ─────────────────────────────────────────────────
  const updatePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return }
    if (password !== confirm) { setError('Passwords do not match.'); return }
    setLoading(true); setError('')
    const { error: err } = await supabase.auth.updateUser({ password })
    if (err) { setError(err.message); setLoading(false); return }
    setStep('done'); setLoading(false)
  }

  // OTP digit input handlers
  const handleDigit = (idx: number, val: string) => {
    const d = val.replace(/\D/g, '').slice(-1)
    const next = [...digits]; next[idx] = d; setDigits(next)
    if (d && idx < 5) inputRefs.current[idx + 1]?.focus()
  }
  const handleDigitKey = (idx: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus()
    }
  }
  const handleDigitPaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (pasted.length === 6) {
      setDigits(pasted.split(''))
      inputRefs.current[5]?.focus()
    }
    e.preventDefault()
  }

  const stepNum = step === 'email' ? 1 : step === 'otp' ? 2 : 3

  return (
    <div style={{ minHeight: '100vh', background: '#fff', display: 'flex', flexDirection: 'column', ...F }}>
      <header style={{ padding: '16px 24px', borderBottom: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', gap: 10 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <div style={{ width: 32, height: 32, position: 'relative' }}>
            <Image src="/beetroot-icon.png" alt="LiveKaart" fill style={{ objectFit: 'contain' }} />
          </div>
          <span style={{ fontWeight: 800, fontSize: 22, color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
        </a>
      </header>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 24px' }}>
        <div style={{ width: '100%', maxWidth: 440 }}>

          {/* Step indicators */}
          {step !== 'done' && (
            <div style={{ display: 'flex', gap: 6, marginBottom: 32, alignItems: 'center' }}>
              {['Enter email', 'Verify code', 'New password'].map((label, i) => {
                const num = i + 1
                const active = num === stepNum
                const done = num < stepNum
                return (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.75rem', background: done ? '#16a34a' : active ? '#6b1a32' : '#e8d9c3', color: done || active ? '#fff' : '#8b6e58', flexShrink: 0 }}>
                      {done ? '✓' : num}
                    </div>
                    <span style={{ fontSize: '0.75rem', fontWeight: active ? 700 : 400, color: active ? '#2c1810' : '#8b6e58', whiteSpace: 'nowrap' }}>{label}</span>
                    {i < 2 && <div style={{ width: 24, height: 1, background: '#e8d9c3', flexShrink: 0 }} />}
                  </div>
                )
              })}
            </div>
          )}

          {/* ── Step 1: Email ────────────────────────────────────────────── */}
          {step === 'email' && (
            <>
              <h1 style={{ ...G, fontWeight: 700, fontSize: '1.8rem', color: '#2c1810', marginBottom: 6 }}>Reset password</h1>
              <p style={{ color: '#8b6e58', fontSize: '0.9rem', marginBottom: 28 }}>
                Enter your email and we will send a 6-digit code to verify it is you.
              </p>
              <form onSubmit={sendOtp} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>Email address</label>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                    placeholder="you@example.com" style={IN}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                    onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
                  />
                </div>
                {error && <div style={{ background: '#fff0f0', border: '1px solid #fca5a5', borderRadius: 8, padding: '10px 12px', fontSize: '0.82rem', color: '#dc2626' }}>{error}</div>}
                <button type="submit" disabled={loading} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, padding: '14px', fontWeight: 700, fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1 }}>
                  {loading ? 'Sending code...' : 'Send verification code'}
                </button>
              </form>
              <p style={{ textAlign: 'center', marginTop: 20, fontSize: '0.85rem', color: '#8b6e58' }}>
                Remembered it?{' '}
                <a href="/login" style={{ color: '#6b1a32', fontWeight: 700, textDecoration: 'none' }}>Log in</a>
              </p>
            </>
          )}

          {/* ── Step 2: OTP ─────────────────────────────────────────────── */}
          {step === 'otp' && (
            <>
              <h1 style={{ ...G, fontWeight: 700, fontSize: '1.8rem', color: '#2c1810', marginBottom: 6 }}>Enter your code</h1>
              <p style={{ color: '#8b6e58', fontSize: '0.9rem', marginBottom: 28 }}>
                We sent a 6-digit code to <strong style={{ color: '#2c1810' }}>{email}</strong>. Check your inbox (and spam folder).
              </p>
              <form onSubmit={verifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }} onPaste={handleDigitPaste}>
                  {digits.map((d, i) => (
                    <input
                      key={i}
                      ref={el => { inputRefs.current[i] = el }}
                      type="text" inputMode="numeric" maxLength={1} value={d}
                      onChange={e => handleDigit(i, e.target.value)}
                      onKeyDown={e => handleDigitKey(i, e)}
                      style={{ width: 52, height: 60, textAlign: 'center', fontSize: '1.5rem', fontWeight: 700, border: `2px solid ${d ? '#6b1a32' : '#e8d9c3'}`, borderRadius: 12, outline: 'none', color: '#2c1810', background: d ? '#fdfaf6' : '#fff' }}
                      onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                      onBlur={e => (e.target.style.borderColor = d ? '#6b1a32' : '#e8d9c3')}
                    />
                  ))}
                </div>
                {error && <div style={{ background: '#fff0f0', border: '1px solid #fca5a5', borderRadius: 8, padding: '10px 12px', fontSize: '0.82rem', color: '#dc2626', textAlign: 'center' }}>{error}</div>}
                <button type="submit" disabled={loading || digits.join('').length !== 6} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, padding: '14px', fontWeight: 700, fontSize: '0.95rem', cursor: (loading || digits.join('').length !== 6) ? 'not-allowed' : 'pointer', opacity: (loading || digits.join('').length !== 6) ? 0.7 : 1 }}>
                  {loading ? 'Verifying...' : 'Verify code'}
                </button>
                <button type="button" onClick={() => { setDigits(['','','','','','']); sendOtp({ preventDefault: () => {} } as React.FormEvent) }}
                  style={{ background: 'none', border: 'none', color: '#6b1a32', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>
                  Resend code
                </button>
              </form>
            </>
          )}

          {/* ── Step 3: New password ─────────────────────────────────────── */}
          {step === 'password' && (
            <>
              <h1 style={{ ...G, fontWeight: 700, fontSize: '1.8rem', color: '#2c1810', marginBottom: 6 }}>Set new password</h1>
              <p style={{ color: '#8b6e58', fontSize: '0.9rem', marginBottom: 28 }}>
                Choose a strong password for your account.
              </p>
              <form onSubmit={updatePassword} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>New password</label>
                  <div style={{ position: 'relative' }}>
                    <input type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required
                      placeholder="At least 8 characters" style={{ ...IN, paddingRight: 44 }}
                      onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                      onBlur={e => (e.target.style.borderColor = '#e8d9c3')}
                    />
                    <button type="button" onClick={() => setShowPw(p => !p)}
                      style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#8b6e58', fontSize: '0.8rem', fontWeight: 600 }}>
                      {showPw ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {password.length > 0 && (
                    <div style={{ marginTop: 6, display: 'flex', gap: 4 }}>
                      {[...Array(4)].map((_, i) => (
                        <div key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: password.length >= (i + 1) * 2 ? (password.length >= 12 ? '#16a34a' : password.length >= 8 ? '#f59e0b' : '#dc2626') : '#e8d9c3' }} />
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: '#2c1810', marginBottom: 6 }}>Confirm password</label>
                  <input type={showPw ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} required
                    placeholder="Re-enter your new password" style={{ ...IN, borderColor: confirm && confirm !== password ? '#dc2626' : '#e8d9c3' }}
                    onFocus={e => (e.target.style.borderColor = '#6b1a32')}
                    onBlur={e => (e.target.style.borderColor = confirm && confirm !== password ? '#dc2626' : '#e8d9c3')}
                  />
                  {confirm && confirm !== password && <p style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: 4 }}>Passwords do not match</p>}
                </div>
                {error && <div style={{ background: '#fff0f0', border: '1px solid #fca5a5', borderRadius: 8, padding: '10px 12px', fontSize: '0.82rem', color: '#dc2626' }}>{error}</div>}
                <button type="submit" disabled={loading} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, padding: '14px', fontWeight: 700, fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1 }}>
                  {loading ? 'Updating...' : 'Update password'}
                </button>
              </form>
            </>
          )}

          {/* ── Done ─────────────────────────────────────────────────────── */}
          {step === 'done' && (
            <div style={{ textAlign: 'center' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#f0fdf4', border: '2px solid #d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', fontSize: '2rem' }}>
                ✓
              </div>
              <h1 style={{ ...G, fontWeight: 700, fontSize: '1.8rem', color: '#2c1810', marginBottom: 10 }}>Password updated</h1>
              <p style={{ color: '#8b6e58', fontSize: '0.9rem', marginBottom: 28 }}>
                Your password has been changed successfully. You can now log in with your new password.
              </p>
              <a href="/login" style={{ display: 'inline-block', background: '#6b1a32', color: '#f0e6d6', padding: '13px 32px', borderRadius: 12, fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none' }}>
                Log in now
              </a>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
