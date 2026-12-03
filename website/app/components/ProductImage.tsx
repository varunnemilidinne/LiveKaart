'use client'
import { useState } from 'react'

interface Props {
  imageUrl: string
  searchQuery: string
  alt: string
  storeColor?: string
}

export default function ProductImage({ imageUrl, searchQuery, alt, storeColor }: Props) {
  const [src,    setSrc]    = useState<string | null>(imageUrl || null)
  const [loaded, setLoaded] = useState(false)
  const [error,  setError]  = useState(false)
  const [tried,  setTried]  = useState(false)

  const handleError = async () => {
    if (tried) { setError(true); return }
    setTried(true)
    try {
      const res  = await fetch(`/api/product-image?q=${encodeURIComponent(searchQuery)}`)
      const data = await res.json()
      if (!data.url) { setError(true); return }

      // Pre-validate on client before setting src — prevents console 404s
      const check = await fetch(data.url, { method: 'GET', headers: { Range: 'bytes=0-0' } })
        .then(r => r.ok || r.status === 206)
        .catch(() => false)

      if (check) setSrc(data.url)
      else setError(true)
    } catch {
      setError(true)
    }
  }

  if (error || !src) {
    return (
      <div style={{
        width: '100%', height: '100%', display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: storeColor ? `${storeColor}15` : '#f5f0eb',
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 28, fontWeight: 900, color: storeColor ? `${storeColor}60` : '#d9c9b5', letterSpacing: -1 }}>
            {alt.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()}
          </div>
          <p style={{ fontSize: 10, color: '#c9b59a', marginTop: 4, padding: '0 8px', lineHeight: 1.3 }}>
            {alt.slice(0, 22)}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#fafaf8' }}>
      {!loaded && (
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg,#f0ebe4 25%,#faf6f0 50%,#f0ebe4 75%)', backgroundSize: '200% 100%' }} />
      )}
      <img
        src={src}
        alt={alt}
        style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 8, opacity: loaded ? 1 : 0, transition: 'opacity 0.3s' }}
        onLoad={() => setLoaded(true)}
        onError={handleError}
      />
    </div>
  )
}
