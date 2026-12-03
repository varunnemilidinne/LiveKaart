'use client'
import Image from 'next/image'
import { supabase } from '@/app/lib/supabase'

const NAV = [
  { href: '/admin',               label: 'Overview',      icon: 'M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z' },
  { href: '/admin/stores',        label: 'Stores',        icon: 'M2 7h20M5 7V5a1 1 0 011-1h12a1 1 0 011 1v2M3 7l2 13h14l2-13' },
  { href: '/admin/products',      label: 'Products',      icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' },
  { href: '/admin/deals',         label: 'Deals',         icon: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7' },
  { href: '/admin/events',        label: 'Events',        icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
  { href: '/admin/flyers',        label: 'Flyers',        icon: 'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z' },
  { href: '/admin/bulk-upload',   label: 'Bulk Upload',   icon: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12' },
  { href: '/admin/requests',      label: 'Requests',      icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2' },
  { href: '/admin/deletions',     label: 'Deletions',     icon: 'M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m-9 4v6m4-6v6M5 6l1 14a2 2 0 002 2h8a2 2 0 002-2l1-14' },
  { href: '/admin/users',         label: 'Users',         icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75' },
  { href: '/admin/agents',        label: 'Agents',        icon: 'M12 2a10 10 0 100 20A10 10 0 0012 2zm0 0v4m0 12v4M2 12h4m12 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83' },
  { href: '/admin/analytics',     label: 'Analytics',     icon: 'M18 20V10M12 20V4M6 20v-6' },
  { href: '/admin/broadcast',     label: 'Broadcast',     icon: 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z' },
  { href: '/admin/errors',        label: 'Errors',        icon: 'M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z' },
  { href: '/admin/ops',           label: 'Production health', icon: 'M22 12h-4l-3 9L9 3l-3 9H2' },
]

export function MenuButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} title={open ? 'Close menu' : 'Open menu'}
      style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', background: 'none', border: '1px solid #3d1a28', borderRadius: 8, color: '#c9a89a', cursor: 'pointer', flexShrink: 0 }}>
      <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
    </button>
  )
}

export default function AdminSidebar({ onClose }: { onClose?: () => void }) {
  const signOut = async () => {
    await fetch('/api/admin/auth', { method: 'DELETE' })
    await supabase.auth.signOut()
    localStorage.removeItem('lk_admin_token')
    window.location.replace('/admin/login')
  }

  return (
    <aside style={{ width: 220, background: '#1a0a0f', borderRight: '1px solid #3d1a28', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
      <div style={{ padding: '20px 20px 16px', borderBottom: '1px solid #3d1a28' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {onClose && <MenuButton open onClick={onClose} />}
          <Image src="/beetroot-icon.png" alt="LiveKaart" width={28} height={28} style={{ objectFit: 'contain' }} />
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#f0e6d6', letterSpacing: '-0.02em' }}>LiveKaart</div>
            <div style={{ fontSize: 10, color: '#6b1a32', fontWeight: 700, letterSpacing: '0.08em' }}>ADMIN</div>
          </div>
        </div>
      </div>

      <nav style={{ padding: '12px 10px', flex: 1 }}>
        {NAV.map(n => (
          <a key={n.href} href={n.href}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 9, marginBottom: 2, color: '#c9a89a', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 600 }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(107,26,50,0.2)'; (e.currentTarget as HTMLElement).style.color = '#f0e6d6' }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent'; (e.currentTarget as HTMLElement).style.color = '#c9a89a' }}>
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d={n.icon}/></svg>
            {n.label}
          </a>
        ))}
      </nav>

      <div style={{ padding: '12px 10px', borderTop: '1px solid #3d1a28' }}>
        <a href="/" target="_blank" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', color: '#8b6e58', textDecoration: 'none', fontSize: '0.8rem', borderRadius: 8 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" strokeLinecap="round" strokeLinejoin="round"/></svg>
          View live site
        </a>
        <button onClick={signOut} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', color: '#8b6e58', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.8rem', borderRadius: 8 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Sign out
        </button>
      </div>
    </aside>
  )
}
