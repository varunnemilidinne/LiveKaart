import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// One-time backfill: geocode all businesses that have an address but no lat/lng.
// POST /api/admin/geocode-stores  (admin only)
//
// This writes to `businesses`, so it must not be a GET: a crawler, link preview
// or anonymous probe could trigger it. GET now returns 405 (no GET export).
export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Fetch stores missing coordinates but with some address info
  const { data: stores, error } = await supabaseAdmin
    .from('businesses')
    .select('id, name, address, city')
    .or('latitude.is.null,longitude.is.null')
    .not('address', 'is', null)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!stores || stores.length === 0) return NextResponse.json({ message: 'All stores already have coordinates', updated: 0 })

  const results: { name: string; status: string; lat?: number; lng?: number }[] = []

  for (const store of stores) {
    const parts = [store.address, store.city].filter(Boolean)
    if (parts.length === 0) { results.push({ name: store.name, status: 'skipped — no address' }); continue }

    const query = encodeURIComponent(parts.join(', ') + ', USA')
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${query}`,
        { headers: { 'User-Agent': 'LiveKaart/1.0 geocode-backfill' } }
      )
      const data = await resp.json()
      if (!data[0]) { results.push({ name: store.name, status: 'not found' }); continue }

      const lat = parseFloat(data[0].lat)
      const lng = parseFloat(data[0].lon)

      await supabaseAdmin
        .from('businesses')
        .update({ latitude: lat, longitude: lng })
        .eq('id', store.id)

      results.push({ name: store.name, status: 'updated', lat, lng })

      // Nominatim rate limit: 1 request/second
      await new Promise(r => setTimeout(r, 1100))
    } catch (e) {
      results.push({ name: store.name, status: `error: ${e}` })
    }
  }

  const updated = results.filter(r => r.status === 'updated').length
  return NextResponse.json({ updated, total: stores.length, results })
}
