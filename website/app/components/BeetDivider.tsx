import Image from 'next/image'

/** Decorative section break with the half-beetroot peeking from sides */
export default function BeetDivider({ side = 'right' }: { side?: 'left' | 'right' | 'both' }) {
  return (
    <div className="relative h-40 overflow-hidden pointer-events-none select-none">
      {(side === 'left' || side === 'both') && (
        <div className="absolute left-0 bottom-0 w-48 h-48" style={{ transform: 'scaleX(-1)' }}>
          <Image src="/beetroot-right.png" alt="" fill style={{ objectFit: 'contain', objectPosition: 'right bottom' }} />
        </div>
      )}
      {(side === 'right' || side === 'both') && (
        <div className="absolute right-0 bottom-0 w-48 h-48">
          <Image src="/beetroot-right.png" alt="" fill style={{ objectFit: 'contain', objectPosition: 'right bottom' }} />
        </div>
      )}
    </div>
  )
}
