'use client'

interface StoreShape {
  name: string
  short?: string
  color?: string
  logo_url?: string | null
}

function getInitials(name: string): string {
  return name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

function nameToColor(name: string): string {
  const colors = ['#6b1a32','#ea580c','#7c3aed','#d97706','#dc2626','#0891b2','#059669','#6366f1','#8b6e58']
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) & 0xffffffff
  return colors[Math.abs(h) % colors.length]
}

export default function StoreLogo({ store, size = 80 }: { store: StoreShape; size?: number }) {
  const fontSize = size * 0.32
  const radius = size * 0.22
  const color = store.color ?? nameToColor(store.name)
  const short = store.short ?? getInitials(store.name)

  if (store.logo_url) {
    return (
      <div style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', border: '1.5px solid #e8d9c3', flexShrink: 0, background: '#fdfaf6' }}>
        <img src={store.logo_url} alt={store.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    )
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `linear-gradient(135deg, ${color}18, ${color}35)`,
        border: `1.5px solid ${color}25`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: `0 2px 8px ${color}20`,
        flexShrink: 0,
      }}
    >
      <span style={{ fontSize, fontWeight: 900, color, letterSpacing: '-0.5px', lineHeight: 1 }}>
        {short}
      </span>
    </div>
  )
}
