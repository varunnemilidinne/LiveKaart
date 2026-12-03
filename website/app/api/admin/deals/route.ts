import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function GET(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const businessId = req.nextUrl.searchParams.get('business_id') ?? ''
  let q = supabaseAdmin
    .from('deals')
    .select('*, businesses(name)')
    .order('created_at', { ascending: false })
  if (businessId) q = q.eq('business_id', businessId)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await req.json()
    const { title, description, price, original_price, category, business_id, store_name, city, expiry_date, photo_url, status } = body
    const { data, error } = await supabaseAdmin
      .from('deals')
      .insert({ id: crypto.randomUUID(), created_at: new Date().toISOString(), title, description: description ?? null, price: price ?? null, original_price: original_price ? parseFloat(original_price) : null, category, business_id: business_id || null, store_name: store_name || null, city: city || null, expiry_date: expiry_date || null, photo_url: photo_url || null, source: 'admin', status: status || 'approved' })
      .select()
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data)
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}
