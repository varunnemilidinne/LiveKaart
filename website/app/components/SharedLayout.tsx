'use client'
import { useState, ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import Image from 'next/image'
import Logo from './Logo'
import CartDrawer from './CartDrawer'
import { useCart } from '../context/CartContext'
import { useLocation } from '../hooks/useLocation'

const NAV = [
  { label: 'Home',   href: '/' },
  { label: 'Stores', href: '/stores' },
  { label: 'Deals',  href: '/deals' },
  { label: 'Offers', href: '/offers' },
  { label: 'Flyers', href: '/flyers' },
]

export default function SharedLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [cartOpen, setCartOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { count } = useCart()
  const { hasLocation, requestLocation } = useLocation()

  return (
    <div style={{ minHeight: '100vh', background: '#ffffff', fontFamily: 'Georgia, serif' }}>
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />

      {/* ── Header ─────────────────────────────────────────────── */}
      <header style={{ background: '#ffffff', borderBottom: '1px solid #e8d9c3', position: 'sticky', top: 0, zIndex: 40 }}>
        <div style={{ maxWidth: 1400, margin: '0 auto', padding: '0 24px', height: 64, display: 'flex', alignItems: 'center', gap: 16 }}>

          <button className="md:hidden" onClick={() => setMenuOpen(!menuOpen)}>
            <svg width="20" height="20" fill="none" stroke="#6b1a32" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round"/>
            </svg>
          </button>

          <Logo size={34} />

          {/* Search */}
          <div style={{ flex: 1, maxWidth: 520 }}>
            <div style={{ position: 'relative' }}>
              <svg style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} width="16" height="16" fill="none" stroke="#8b6e58" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" strokeLinecap="round"/>
              </svg>
              <input
                type="text"
                placeholder="Search stores, products, deals..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ width: '100%', paddingLeft: 38, paddingRight: 16, paddingTop: 9, paddingBottom: 9, border: '1.5px solid #e8d9c3', borderRadius: 9999, fontSize: '0.875rem', color: '#2c1810', outline: 'none', fontFamily: 'Georgia, serif', background: '#fdfaf6' }}
              />
            </div>
          </div>

          {/* Location */}
          <button onClick={requestLocation} className="hidden md:flex" style={{ alignItems: 'center', gap: 5, fontSize: '0.82rem', fontWeight: 600, color: hasLocation ? '#3d4e2a' : '#6b1a32', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Georgia, serif', whiteSpace: 'nowrap' }}>
            <svg width="14" height="14" fill={hasLocation ? '#3d4e2a' : '#6b1a32'} viewBox="0 0 24 24">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
            </svg>
            {hasLocation ? 'Location on' : 'Northern Virginia'}
          </button>

          {/* Cart */}
          <button onClick={() => setCartOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 9999, padding: '8px 18px', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'Georgia, serif', position: 'relative' }}>
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Cart
            {count > 0 && (
              <span style={{ position: 'absolute', top: -6, right: -6, background: '#3d4e2a', color: '#f0e6d6', fontSize: 10, fontWeight: 700, width: 18, height: 18, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {count}
              </span>
            )}
          </button>
        </div>

      </header>

      {/* Mobile menu */}
      {menuOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(44,24,16,0.5)', zIndex: 50 }} onClick={() => setMenuOpen(false)}>
          <div style={{ background: '#fdfaf6', width: 240, height: '100%', padding: 24 }} onClick={e => e.stopPropagation()}>
            <Logo size={28} className="mb-6" />
            {NAV.map(n => (
              <a key={n.href} href={n.href}
                style={{ display: 'block', padding: '12px 0', borderBottom: '1px solid #e8d9c3', fontFamily: 'Georgia, serif', fontWeight: 600, color: pathname === n.href ? '#6b1a32' : '#2c1810', textDecoration: 'none' }}>
                {n.label}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Page content */}
      {children}

      {/* Footer */}
      <footer style={{ background: '#2c1810', padding: '32px 24px', marginTop: 48 }}>
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <Logo size={30} />
          <div style={{ display: 'flex', gap: 24 }}>
            {['Privacy', 'Terms', 'Contact'].map(l => (
              <a key={l} href={l === 'Contact' ? 'mailto:support@livekaart.com' : `/${l.toLowerCase()}`}
                style={{ fontFamily: 'Georgia, serif', fontSize: '0.8rem', color: '#8b6e58', textDecoration: 'none' }}>
                {l}
              </a>
            ))}
          </div>
          <p style={{ fontFamily: 'Georgia, serif', fontSize: '0.75rem', color: '#8db86e' }}>© 2026 LiveKaart</p>
        </div>
      </footer>
    </div>
  )
}
