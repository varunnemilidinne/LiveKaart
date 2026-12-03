import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import { syncProductToDeal } from '@/app/lib/sync-product-deal'

export async function GET(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const store      = req.nextUrl.searchParams.get('store')       ?? ''
  const businessId = req.nextUrl.searchParams.get('business_id') ?? ''

  if (businessId) {
    // Union products by store_name AND business_id to surface all linked records
    const [{ data: byName }, { data: byBizId }] = await Promise.all([
      store
        ? supabaseAdmin.from('products').select('*').ilike('store_name', `%${store}%`)
        : Promise.resolve({ data: [] as any[] }),
      supabaseAdmin.from('products').select('*').eq('business_id', businessId),
    ])
    const map = new Map<string, any>()
    for (const p of [...(byName ?? []), ...(byBizId ?? [])]) map.set(p.id, p)
    const merged = Array.from(map.values()).sort((a, b) =>
      (a.category ?? '').localeCompare(b.category ?? '') || (a.name ?? '').localeCompare(b.name ?? ''))
    return NextResponse.json(merged)
  }

  let q = supabaseAdmin.from('products').select('*').order('category').order('name')
  if (store) q = q.ilike('store_name', `%${store}%`)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json()
  const { store_name, name, category, price, description, brand, unit, photo_url, in_stock, business_id } = body

  if (!store_name || !name || !category || price == null)
    return NextResponse.json({ error: 'store_name, name, category and price are required' }, { status: 400 })

  const { data, error } = await supabaseAdmin
    .from('products')
    .upsert(
      { store_name, name, category, price, description, brand, unit, photo_url, in_stock: in_stock ?? true, business_id: business_id ?? null, updated_at: new Date().toISOString() },
      { onConflict: 'store_name,name,category', ignoreDuplicates: false }
    )
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Mirror to deals table so product appears on mobile app immediately
  syncProductToDeal({ store_name, name, category, price, description, brand, unit, photo_url, in_stock: in_stock ?? true, business_id })

  return NextResponse.json(data)
}
