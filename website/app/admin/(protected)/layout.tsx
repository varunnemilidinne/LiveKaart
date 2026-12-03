'use client'
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import AdminSidebar, { MenuButton } from './AdminSidebar'
import { supabase } from '@/app/lib/supabase'

export default function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const router = useRouter()
  const pathname = usePathname()
  // Sidebar opens and closes with the menu button. Production health starts closed
  // (it has its own header); other admin pages start open. Each remembers its last state.
  const area = pathname?.startsWith('/admin/ops') ? 'ops' : 'admin'
  const [open, setOpen] = useState(area !== 'ops')
  useEffect(() => {
    try { const v = localStorage.getItem(`lk_admin_sidebar_${area}`); setOpen(v ? v === 'open' : area !== 'ops') } catch { setOpen(area !== 'ops') }
  }, [area])
  const toggle = (next: boolean) => { setOpen(next); try { localStorage.setItem(`lk_admin_sidebar_${area}`, next ? 'open' : 'closed') } catch {} }

  useEffect(() => {
    // Admin pages send localStorage 'lk_admin_token' as a Bearer token. It holds the current Supabase
    // session token (about an hour), kept fresh here whenever Supabase refreshes the session.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) localStorage.setItem('lk_admin_token', session.access_token)
      else localStorage.removeItem('lk_admin_token')
    })
    const check = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        const token = data.session?.access_token
        if (!token) { setAuthed(false); return }
        localStorage.setItem('lk_admin_token', token)
        const res = await fetch('/api/admin/auth', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
        setAuthed(res.ok && !!(await res.json()).authed)
      } catch {
        setAuthed(false)
      }
    }
    check()
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (authed === false) router.replace('/admin/login')
  }, [authed, router])

  // Also update sidebar sign-out to clear localStorage
  useEffect(() => {
    (window as any).__adminSignOut = async () => {
      await supabase.auth.signOut()
      localStorage.removeItem('lk_admin_token')
      router.replace('/admin/login')
    }
  }, [router])

  if (authed === null) {
    return (
      <div style={{ minHeight: '100vh', background: '#0f0609', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 36, height: 36, border: '3px solid #6b1a32', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    )
  }

  if (!authed) return null

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#0f0609', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {open ? <AdminSidebar onClose={() => toggle(false)} /> : (
        <div style={{ width: 52, flexShrink: 0, background: '#1a0a0f', borderRight: '1px solid #3d1a28', display: 'flex', justifyContent: 'center', paddingTop: 12 }}>
          <div style={{ position: 'sticky', top: 12, height: 34 }}><MenuButton open={false} onClick={() => toggle(true)} /></div>
        </div>
      )}
      <main style={{ flex: 1, overflow: 'auto', minWidth: 0 }}>{children}</main>
    </div>
  )
}
