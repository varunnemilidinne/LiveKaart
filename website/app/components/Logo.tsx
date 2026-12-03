import Image from 'next/image'

interface Props {
  size?: number
  className?: string
  showIcon?: boolean
}

// Single brand standard — never override these colors
const LIVE_COLOR  = '#2b140f'
const KAART_COLOR = '#8b173b'

export default function Logo({ size = 36, className = '', showIcon = true }: Props) {
  const iconSize = Math.round(size * 0.9)
  const fontSize = Math.round(size * 0.65)

  return (
    <a
      href="/"
      className={className}
      style={{
        textDecoration: 'none',
        flexShrink: 0,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
      }}
    >
      {showIcon && (
        <Image
          src="/beetroot-full.png"
          alt="LiveKaart"
          width={iconSize}
          height={iconSize}
          priority
          style={{ objectFit: 'contain', display: 'block' }}
        />
      )}
      <span
        className="lk-logo-text"
        style={{
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
          fontWeight: 800,
          fontSize,
          letterSpacing: '-0.03em',
          lineHeight: 1,
          userSelect: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ color: LIVE_COLOR }}>Live</span>
        <span style={{ color: KAART_COLOR }}>Kaart</span>
      </span>
    </a>
  )
}
