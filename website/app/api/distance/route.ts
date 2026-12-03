import { NextRequest, NextResponse } from 'next/server'

const CORS = { 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function POST(req: NextRequest) {
  const KEY = process.env.GOOGLE_PLACES_API_KEY
  if (!KEY) return NextResponse.json({ error: 'Not configured' }, { status: 503, headers: CORS })

  const { originLat, originLng, destinations } = await req.json()
  if (!originLat || !originLng || !Array.isArray(destinations) || destinations.length === 0) {
    return NextResponse.json({ error: 'Missing params' }, { status: 400, headers: CORS })
  }

  // Batch max 25 destinations per Distance Matrix request
  const batch = destinations.slice(0, 25)
  const destStr = batch.map((d: { lat: number; lng: number }) => `${d.lat},${d.lng}`).join('|')
  const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${originLat},${originLng}&destinations=${destStr}&mode=driving&units=imperial&key=${KEY}`

  const res = await fetch(url)
  const data = await res.json()

  if (data.status !== 'OK') {
    console.error('[distance] Google error:', data.status, data.error_message)
    return NextResponse.json({ error: data.status, message: data.error_message }, { status: 502, headers: CORS })
  }

  const results = (data.rows[0]?.elements ?? []).map((el: any, i: number) => {
    if (el.status !== 'OK') return { index: i, distanceMi: null, driveMinutes: null }
    const distanceMi = Math.round((el.distance.value / 1609.34) * 10) / 10
    const driveMinutes = Math.round(el.duration.value / 60)
    return { index: i, distanceMi, driveMinutes }
  })

  return NextResponse.json({ results }, { headers: CORS })
}
