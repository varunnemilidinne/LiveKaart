'use client'
import { useState, useCallback } from 'react'
import Cropper from 'react-easy-crop'

interface Area { x: number; y: number; width: number; height: number }

async function cropImageBlob(imageSrc: string, pixelCrop: Area): Promise<Blob> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image()
    img.addEventListener('load', () => resolve(img))
    img.addEventListener('error', reject)
    img.setAttribute('crossOrigin', 'anonymous')
    img.src = imageSrc
  })
  const canvas = document.createElement('canvas')
  canvas.width = pixelCrop.width
  canvas.height = pixelCrop.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height, 0, 0, pixelCrop.width, pixelCrop.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('Canvas is empty')), 'image/jpeg', 0.92)
  })
}

interface Props {
  imageSrc: string
  aspect?: number   // 1 = square, 4/3 = landscape; defaults to 1
  onDone: (blob: Blob, previewUrl: string) => void
  onCancel: () => void
}

export default function ImageAdjuster({ imageSrc, aspect = 1, onDone, onCancel }: Props) {
  const [crop, setCrop]       = useState({ x: 0, y: 0 })
  const [zoom, setZoom]       = useState(1)
  const [croppedArea, setCroppedArea] = useState<Area | null>(null)
  const [saving, setSaving]   = useState(false)

  const onCropComplete = useCallback((_: Area, pixels: Area) => {
    setCroppedArea(pixels)
  }, [])

  const handleDone = async () => {
    if (!croppedArea) return
    setSaving(true)
    try {
      const blob = await cropImageBlob(imageSrc, croppedArea)
      const url  = URL.createObjectURL(blob)
      onDone(blob, url)
    } catch {
      setSaving(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.85)', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', flexShrink: 0 }}>
        <button onClick={onCancel}
          style={{ background: 'rgba(255,255,255,0.12)', border: 'none', borderRadius: 9999, padding: '8px 18px', color: '#fff', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer' }}>
          Cancel
        </button>
        <span style={{ color: '#fff', fontWeight: 700, fontSize: '0.95rem' }}>Adjust Photo</span>
        <button onClick={handleDone} disabled={saving}
          style={{ background: '#6b1a32', border: 'none', borderRadius: 9999, padding: '8px 18px', color: '#fff', fontWeight: 700, fontSize: '0.88rem', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}>
          {saving ? 'Saving...' : 'Use Photo'}
        </button>
      </div>

      {/* Crop area */}
      <div style={{ flex: 1, position: 'relative' }}>
        <Cropper
          image={imageSrc}
          crop={crop}
          zoom={zoom}
          aspect={aspect}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={onCropComplete}
          showGrid={false}
          style={{
            containerStyle: { background: 'transparent' },
            cropAreaStyle: { border: '2px solid rgba(255,255,255,0.8)', borderRadius: aspect === 1 ? 12 : 8 },
          }}
        />
      </div>

      {/* Zoom slider */}
      <div style={{ padding: '16px 40px 28px', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 14 }}>
        <svg width="16" height="16" fill="none" stroke="#fff" strokeWidth="2" viewBox="0 0 24 24" style={{ opacity: 0.7, flexShrink: 0 }}>
          <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35" strokeLinecap="round"/>
          <path d="M8 11h6" strokeLinecap="round"/>
        </svg>
        <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={e => setZoom(Number(e.target.value))}
          style={{ flex: 1, accentColor: '#6b1a32', height: 4, cursor: 'pointer' }} />
        <svg width="18" height="18" fill="none" stroke="#fff" strokeWidth="2" viewBox="0 0 24 24" style={{ opacity: 0.7, flexShrink: 0 }}>
          <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35" strokeLinecap="round"/>
          <path d="M8 11h6M11 8v6" strokeLinecap="round"/>
        </svg>
      </div>

      <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.45)', fontSize: '0.75rem', paddingBottom: 16, marginTop: -8, flexShrink: 0 }}>
        Drag to reposition · Pinch or scroll to zoom
      </p>
    </div>
  )
}
