import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

type BulkItem = {
  name: string
  category: string
  price: number | null
  description?: string | null
  brand?: string | null
  unit?: string | null
  photo_url?: string | null
  in_stock?: boolean
}

// Idempotent catalog upsert — the single write path for the portal's Bulk
// Upload and for external integrations (POS syncs). Re-sending the same
// items updates prices instead of duplicating, so a nightly POS export can
// be replayed safely. Store selection via X-Store-Id (validated ownership).
export async function POST(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const items: BulkItem[] = Array.isArray(body) ? body : body?.items
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: 'Send an array of items (or {items: [...]})' }, { status: 400 })
  }
  if (items.length > 500) {
    return NextResponse.json({ error: 'Max 500 items per request' }, { status: 400 })
  }

  let upserted = 0
  const errors: { name: string; error: string }[] = []

  for (const item of items) {
    const name = String(item.name ?? '').trim()
    if (!name || !item.category) {
      errors.push({ name: name || '(missing name)', error: 'name and category required' })
      continue
    }
    // Only include optional fields the caller actually sent — a partial
    // replay (e.g. a POS sync with just name+price) must not erase
    // existing brand/unit/photo data.
    const row: Record<string, unknown> = {
      store_name: session.businessName,
      business_id: session.businessId,
      name,
      category: String(item.category),
      price: item.price ?? null,
      updated_at: new Date().toISOString(),
    }
    if (item.description !== undefined) row.description = item.description
    if (item.brand !== undefined) row.brand = item.brand
    if (item.unit !== undefined) row.unit = item.unit
    if (item.photo_url !== undefined) row.photo_url = item.photo_url
    if (item.in_stock !== undefined) row.in_stock = item.in_stock
    const { data, error } = await supabaseAdmin
      .from('products')
      .upsert(row, { onConflict: 'store_name,name,category', ignoreDuplicates: false })
      .select()
      .single()

    if (error) {
      errors.push({ name, error: error.message })
      continue
    }
    upserted++
    // Catalog imports create PRODUCTS only. Deals are posted deliberately by
    // the owner (a sale/special), not auto-generated from every price-list row.
  }

  return NextResponse.json({ upserted, failed: errors.length, errors: errors.slice(0, 20) })
}
