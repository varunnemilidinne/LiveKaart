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

async function fullImageBlob(imageSrc: string): Promise<Blob> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image()
    img.addEventListener('load', () => resolve(img))
    img.addEventListener('error', reject)
    img.setAttribute('crossOrigin', 'anonymous')
    img.src = imageSrc
  })
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('Canvas is empty')), 'image/jpeg', 0.92)
  })
}

interface Props {
  imageSrc: string
  aspect?: number
  allowFull?: boolean
  onDone: (blob: Blob, previewUrl: string) => void
  onCancel: () => void
}

export default function ImageAdjuster({ imageSrc, aspect = 1, allowFull = false, onDone, onCancel }: Props) {
  const [crop, setCrop]             = useState({ x: 0, y: 0 })
  const [zoom, setZoom]             = useState(1)
  const [croppedArea, setCroppedArea] = useState<Area | null>(null)
  const [saving, setSaving]         = useState(false)

  const onCropComplete = useCallback((_: Area, pixels: Area) => {
    setCroppedArea(pixels)
  }, [])

  const handleDone = async () => {
    if (!croppedArea) return
    setSaving(true)
    try {
      const blob = await cropImageBlob(imageSrc, croppedArea)
      onDone(blob, URL.createObjectURL(blob))
    } catch { setSaving(false) }
  }

  const handleFull = async () => {
    setSaving(true)
    try {
      const blob = await fullImageBlob(imageSrc)
      onDone(blob, URL.createObjectURL(blob))
    } catch { setSaving(false) }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.9)', display: 'flex', flexDirection: 'column' }}>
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
          minZoom={0.5}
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

      {/* Zoom controls */}
      <div style={{ padding: '14px 24px 4px', flexShrink: 0 }}>
        <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.45)', fontSize: '0.72rem', margin: '0 0 10px' }}>
          Drag image to reposition
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={() => setZoom(z => Math.max(0.5, z - 0.15))}
            style={{ width: 38, height: 38, borderRadius: '50%', border: '1.5px solid rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: '1.3rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, lineHeight: 1 }}>
            −
          </button>
          <input type="range" min={0.5} max={3} step={0.01} value={zoom} onChange={e => setZoom(Number(e.target.value))}
            style={{ flex: 1, accentColor: '#6b1a32', height: 4, cursor: 'pointer' }} />
          <button onClick={() => setZoom(z => Math.min(3, z + 0.15))}
            style={{ width: 38, height: 38, borderRadius: '50%', border: '1.5px solid rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: '1.3rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, lineHeight: 1 }}>
            +
          </button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, padding: '0 4px' }}>
          <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: '0.65rem' }}>Zoom out</span>
          <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: '0.65rem' }}>Zoom in</span>
        </div>
      </div>

      {allowFull && (
        <div style={{ textAlign: 'center', paddingBottom: 24, flexShrink: 0 }}>
          <button onClick={handleFull} disabled={saving}
            style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 9999, padding: '8px 22px', color: '#fff', fontWeight: 600, fontSize: '0.82rem', cursor: saving ? 'not-allowed' : 'pointer' }}>
            Use full image (no crop)
          </button>
        </div>
      )}
    </div>
  )
}
