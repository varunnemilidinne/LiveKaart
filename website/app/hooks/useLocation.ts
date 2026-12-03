'use client'
import { useState, useEffect, useCallback } from 'react'
import { Store } from '../data/stores'

export interface UserLocation {
  lat: number
  lng: number
  loading: boolean
  error: string | null
  label: string | null   // "Brooklyn, NY 11201" or "GPS"
  source: 'gps' | 'manual' | 'none'
}

export function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function estimateDriveMinutes(straightLineMiles: number): number {
  return Math.round((straightLineMiles * 1.35 / 28) * 60)
}

export function navigateToStore(store: Store, userLat?: number, userLng?: number) {
  const destination = encodeURIComponent(
    `${store.address}, ${store.city}, ${store.state} ${store.zip}`
  )
  const url = userLat && userLng
    ? `https://www.google.com/maps/dir/?api=1&origin=${userLat},${userLng}&destination=${destination}&travelmode=driving`
    : `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`
  window.open(url, '_blank', 'noopener,noreferrer')
}

// ── Geocoding ─────────────────────────────────────────────────────────────────
// Uses zippopotam.us for bare zip codes (fast, no key)
// Falls back to Nominatim for full addresses
export async function geocodeAddress(query: string): Promise<{ lat: number; lng: number; label: string } | null> {
  const q = query.trim()
  if (!q) return null

  // Pure US zip code (5 digits)
  if (/^\d{5}$/.test(q)) {
    try {
      const res = await fetch(`https://api.zippopotam.us/us/${q}`)
      if (res.ok) {
        const data = await res.json()
        const place = data.places?.[0]
        if (place) {
          return {
            lat: parseFloat(place.latitude),
            lng: parseFloat(place.longitude),
            label: `${place['place name']}, ${place['state abbreviation']} ${q}`,
          }
        }
      }
    } catch {}
  }

  // Full address or city+zip — use Nominatim (OpenStreetMap, free)
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=us`
    const res = await fetch(url, { headers: { 'Accept-Language': 'en' } })
    if (res.ok) {
      const results = await res.json()
      if (results[0]) {
        return {
          lat: parseFloat(results[0].lat),
          lng: parseFloat(results[0].lon),
          label: results[0].display_name.split(',').slice(0, 3).join(',').trim(),
        }
      }
    }
  } catch {}

  return null
}

export function useLocation() {
  const [location, setLocation] = useState<UserLocation>({
    lat: 0, lng: 0, loading: false, error: null, label: null, source: 'none',
  })

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocation(l => ({ ...l, error: 'Geolocation not supported', source: 'none' }))
      return
    }
    setLocation(l => ({ ...l, loading: true, error: null }))
    navigator.geolocation.getCurrentPosition(
      pos => setLocation({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        loading: false,
        error: null,
        label: 'GPS',
        source: 'gps',
      }),
      err => setLocation(l => ({
        ...l,
        loading: false,
        error: err.code === 1 ? 'Location permission denied' : 'Could not get your location',
        source: 'none',
      })),
      { timeout: 10000, maximumAge: 60000 }
    )
  }, [])

  const setManualLocation = useCallback((lat: number, lng: number, label: string) => {
    setLocation({ lat, lng, loading: false, error: null, label, source: 'manual' })
  }, [])

  // Auto-request GPS on mount
  useEffect(() => { requestLocation() }, [requestLocation])

  const hasLocation = location.lat !== 0 && location.lng !== 0

  const getStoreDistance = useCallback((store: Store) => {
    if (!hasLocation) return null
    return haversine(location.lat, location.lng, store.lat, store.lng)
  }, [location.lat, location.lng, hasLocation])

  const getStoreDriveMinutes = useCallback((store: Store) => {
    const dist = getStoreDistance(store)
    return dist === null ? null : estimateDriveMinutes(dist)
  }, [getStoreDistance])

  return { location, hasLocation, requestLocation, setManualLocation, getStoreDistance, getStoreDriveMinutes }
}
