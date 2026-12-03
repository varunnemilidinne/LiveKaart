import Image from 'next/image'

const S = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const F = { fontFamily: 'Georgia, serif' }

export default function ContactPage() {
  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', ...S }}>
      <header style={{ background: '#fff', borderBottom: '1px solid #e8d9c3', padding: '0 24px', height: 58, display: 'flex', alignItems: 'center', gap: 14 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <Image src="/beetroot-icon.png" alt="LiveKaart" width={30} height={30} style={{ objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: 20, color: '#2c1810', letterSpacing: '-0.03em', ...F }}>LiveKaart</span>
        </a>
        <div style={{ flex: 1 }} />
        <a href="/" style={{ fontSize: '0.82rem', color: '#6b1a32', fontWeight: 600, textDecoration: 'none' }}>Back to home</a>
      </header>

      <div style={{ maxWidth: 640, margin: '0 auto', padding: '48px 24px 80px' }}>
        <h1 style={{ ...F, fontSize: '2rem', fontWeight: 800, color: '#2c1810', marginBottom: 8 }}>Contact Us</h1>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem', marginBottom: 40 }}>We typically respond within 1 business day.</p>

        <div style={{ display: 'grid', gap: 20, marginBottom: 40 }}>
          <a href="mailto:support@livekaart.com" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '20px 24px', background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, textDecoration: 'none' }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#6b1a32', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="20" height="20" fill="none" stroke="#f0e6d6" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" strokeLinecap="round" strokeLinejoin="round"/><polyline points="22,6 12,13 2,6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <div>
              <p style={{ fontWeight: 700, fontSize: '0.95rem', color: '#2c1810', margin: 0, ...F }}>Email Support</p>
              <p style={{ fontSize: '0.85rem', color: '#6b1a32', margin: '3px 0 0' }}>support@livekaart.com</p>
              <p style={{ fontSize: '0.78rem', color: '#8b6e58', margin: '2px 0 0' }}>For general questions, account help, or bug reports</p>
            </div>
          </a>

          <a href="mailto:stores@livekaart.com" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '20px 24px', background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, textDecoration: 'none' }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#3d4e2a', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="20" height="20" fill="none" stroke="#f0e6d6" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" strokeLinecap="round" strokeLinejoin="round"/><polyline points="9 22 9 12 15 12 15 22" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <div>
              <p style={{ fontWeight: 700, fontSize: '0.95rem', color: '#2c1810', margin: 0, ...F }}>Store Owners</p>
              <p style={{ fontSize: '0.85rem', color: '#3d4e2a', margin: '3px 0 0' }}>stores@livekaart.com</p>
              <p style={{ fontSize: '0.78rem', color: '#8b6e58', margin: '2px 0 0' }}>To list your store, update your profile, or get owner support</p>
            </div>
          </a>
        </div>

        <div style={{ padding: '24px', background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14 }}>
          <h2 style={{ ...F, fontSize: '1.05rem', fontWeight: 700, color: '#2c1810', marginBottom: 6, marginTop: 0 }}>Want to list your store?</h2>
          <p style={{ fontSize: '0.85rem', color: '#5a3e2b', lineHeight: 1.7, margin: '0 0 16px' }}>
            Join LiveKaart for free and start showing your live prices and deals to thousands of shoppers near you.
          </p>
          <a href="/list-your-store" style={{ display: 'inline-block', padding: '10px 22px', borderRadius: 9999, background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: '0.85rem', textDecoration: 'none', ...F }}>
            List your store free
          </a>
        </div>

        <div style={{ marginTop: 40, padding: '20px 24px', background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14 }}>
          <p style={{ ...F, fontSize: '0.85rem', color: '#8b6e58', margin: 0 }}>
            LiveKaart, Inc. · support@livekaart.com · livekaart.com
          </p>
        </div>
      </div>
    </div>
  )
}
