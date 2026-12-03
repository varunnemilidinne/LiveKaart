'use client'
import Image from 'next/image'

const S = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const F = { fontFamily: 'Georgia, serif' }

export default function PrivacyPage() {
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

      <div style={{ maxWidth: 760, margin: '0 auto', padding: '48px 24px 80px' }}>
        <h1 style={{ ...F, fontSize: '2rem', fontWeight: 800, color: '#2c1810', marginBottom: 8 }}>Privacy Policy</h1>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem', marginBottom: 40 }}>Last updated: June 2026</p>

        {[
          {
            title: '1. Information We Collect',
            body: `When you create a LiveKaart account, we collect your name, email address, phone number, and home ZIP code / city / state. If you use location features, we collect your approximate GPS coordinates to show nearby stores and deals. We do not sell this information to third parties.`,
          },
          {
            title: '2. How We Use Your Information',
            body: `We use your information to: show you deals and stores near your home address or current location; send you deal alerts and weekly savings summaries if you opt in; allow store owners to post prices and deals relevant to your area; and improve the LiveKaart platform. We do not use your data for advertising to third parties.`,
          },
          {
            title: '3. Location Data',
            body: `LiveKaart uses your home address (ZIP/city you enter during signup) as your default location. If you enable "Use my current location," your GPS coordinates are used temporarily to find nearby stores — they are not stored permanently. You can switch back to your home address at any time.`,
          },
          {
            title: '4. Data Sharing',
            body: `We share your data only with: Supabase (our database provider, used for secure account storage); and store owners who have enrolled on LiveKaart — they can see aggregate deal engagement data, not your personal profile. We never sell your personal information.`,
          },
          {
            title: '5. Data Retention',
            body: `Your account data is retained as long as your account is active. You can delete your account at any time from the Profile page. On deletion, your personal information is permanently removed from our systems within 30 days.`,
          },
          {
            title: '6. Security',
            body: `All data is stored securely using Supabase with row-level security. Passwords are hashed and never stored in plain text. We use HTTPS encryption for all data in transit.`,
          },
          {
            title: '7. Children\'s Privacy',
            body: `LiveKaart is not directed to children under 13. We do not knowingly collect personal information from children. If you believe a child has provided us personal information, please contact us and we will delete it.`,
          },
          {
            title: '8. Contact Us',
            body: `If you have any questions about this Privacy Policy, email us at support@livekaart.com.`,
          },
        ].map(section => (
          <div key={section.title} style={{ marginBottom: 32 }}>
            <h2 style={{ ...F, fontSize: '1.1rem', fontWeight: 700, color: '#2c1810', marginBottom: 10 }}>{section.title}</h2>
            <p style={{ color: '#5a3e2b', lineHeight: 1.75, fontSize: '0.92rem' }}>{section.body}</p>
          </div>
        ))}

        <div style={{ marginTop: 48, padding: '20px 24px', background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14 }}>
          <p style={{ ...F, fontSize: '0.85rem', color: '#8b6e58', margin: 0 }}>
            LiveKaart, Inc. · support@livekaart.com · livekaart.com
          </p>
        </div>
      </div>
    </div>
  )
}
