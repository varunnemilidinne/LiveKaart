import Image from 'next/image'

const F = { fontFamily: 'Georgia, serif' }
const S = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

export default function NotFound() {
  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', ...S }}>
      <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', marginBottom: 48 }}>
        <Image src="/beetroot-icon.png" alt="LiveKaart" width={32} height={32} style={{ objectFit: 'contain' }} />
        <span style={{ fontWeight: 800, fontSize: 22, color: '#2c1810', letterSpacing: '-0.03em', ...F }}>LiveKaart</span>
      </a>
      <h1 style={{ ...F, fontSize: '4rem', fontWeight: 800, color: '#6b1a32', margin: 0, lineHeight: 1 }}>404</h1>
      <p style={{ fontSize: '1.1rem', color: '#2c1810', fontWeight: 600, margin: '16px 0 8px', ...F }}>Page not found</p>
      <p style={{ color: '#8b6e58', fontSize: '0.9rem', margin: '0 0 32px', textAlign: 'center', maxWidth: 360 }}>
        The page you are looking for does not exist or may have moved.
      </p>
      <a href="/" style={{ padding: '12px 28px', borderRadius: 9999, background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: '0.9rem', textDecoration: 'none', ...F }}>
        Back to home
      </a>
    </div>
  )
}
