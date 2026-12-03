import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { CartProvider } from './context/CartContext'
import OpsBeacon from './components/OpsBeacon'
import { Analytics } from '@vercel/analytics/next'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'LiveKaart — Save Money on Every Grocery Run',
  description: 'Compare live prices at local South Asian grocery stores near you. Find the cheapest basmati rice, dal, spices, and more. Never overpay again.',
  keywords: 'Indian grocery prices, South Asian store deals, basmati rice price comparison, desi grocery app',
  icons: {
    icon: '/beetroot-icon.png',
    apple: '/beetroot-icon.png',
  },
  openGraph: {
    title: 'LiveKaart — Save Money on Every Grocery Run',
    description: 'Compare live prices at 20+ local South Asian grocery stores. See who has the best deal before you leave home.',
    url: 'https://livekaart.com',
    siteName: 'LiveKaart',
    type: 'website',
    images: [{ url: 'https://livekaart.com/og-image.png', width: 1200, height: 630, alt: 'LiveKaart — Grocery Deal Comparison' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'LiveKaart — Save Money on Every Grocery Run',
    description: 'Compare live prices at local South Asian grocery stores. Find the cheapest deals near you.',
    images: ['https://livekaart.com/og-image.png'],
  },
  alternates: {
    canonical: 'https://livekaart.com',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`scroll-smooth ${inter.variable}`}>
      <body className={inter.className}>
        <CartProvider>{children}</CartProvider>
        <OpsBeacon />
        <Analytics />
      </body>
    </html>
  )
}
