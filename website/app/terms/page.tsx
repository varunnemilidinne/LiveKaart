'use client'
import Image from 'next/image'

const S = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const F = { fontFamily: 'Georgia, serif' }

export default function TermsPage() {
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
        <h1 style={{ ...F, fontSize: '2rem', fontWeight: 800, color: '#2c1810', marginBottom: 8 }}>Terms of Service</h1>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem', marginBottom: 40 }}>Last updated: June 2026</p>

        {[
          {
            title: '1. Acceptance of Terms',
            body: `By creating an account or using LiveKaart, you agree to these Terms of Service. If you do not agree, do not use the platform.`,
          },
          {
            title: '2. What LiveKaart Is',
            body: `LiveKaart is a platform that aggregates grocery deals, store flyers, and live prices from local and chain stores. We display pricing information provided by store owners and publicly available sources. LiveKaart does not sell groceries directly and is not responsible for the accuracy of prices posted by third-party stores.`,
          },
          {
            title: '3. User Accounts',
            body: `You must be at least 13 years old to create an account. You are responsible for keeping your login credentials secure. You agree not to share your account with others or use another person's account without permission.`,
          },
          {
            title: '4. Store Owner Accounts',
            body: `Businesses that enroll on LiveKaart agree to post accurate, current pricing information. Posting false or misleading prices is prohibited and may result in account termination. Store owners are solely responsible for the deals, events, and information they post.`,
          },
          {
            title: '5. Intellectual Property',
            body: `All brand names, logos, and trademarks displayed on LiveKaart (including Walmart, Costco, Kroger, and other retailers) are the property of their respective owners. LiveKaart does not claim ownership of third-party brand assets. Store flyer images are displayed for informational purposes under fair use.`,
          },
          {
            title: '6. Prohibited Uses',
            body: `You may not use LiveKaart to: scrape or mass-download pricing data; spam or harass other users or store owners; post events or deals that are fraudulent or misleading; violate any applicable laws or regulations.`,
          },
          {
            title: '7. Disclaimer of Warranties',
            body: `LiveKaart is provided "as is." We make no guarantees that prices shown are current or accurate at the time of purchase. Always verify prices at the store before purchasing. We are not responsible for pricing errors or changes made by stores.`,
          },
          {
            title: '8. Limitation of Liability',
            body: `To the maximum extent permitted by law, LiveKaart shall not be liable for any indirect, incidental, or consequential damages arising from your use of the platform, including but not limited to savings you expected but did not receive.`,
          },
          {
            title: '9. Changes to Terms',
            body: `We may update these terms at any time. Continued use of LiveKaart after changes constitutes acceptance of the new terms. We will notify users of significant changes via email.`,
          },
          {
            title: '10. Contact',
            body: `For questions about these terms, contact us at support@livekaart.com.`,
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
