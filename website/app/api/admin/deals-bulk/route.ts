import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin, getAdminUserId } from '@/app/lib/supabase-admin'

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { deals, business_id } = await req.json()
  if (!Array.isArray(deals) || deals.length === 0) {
    return NextResponse.json({ error: 'No deals provided' }, { status: 400 })
  }

  let submitted_by: string | undefined
  try { submitted_by = await getAdminUserId() } catch {}

  let businessMeta: { name: string; city: string | null; latitude: number | null; longitude: number | null } | null = null
  if (business_id) {
    const { data } = await supabaseAdmin
      .from('businesses')
      .select('name, city, latitude, longitude')
      .eq('id', business_id)
      .single()
    businessMeta = data
  }

  const rows = deals.map((d: any) => ({
    id:          randomUUID(),
    title:       String(d.title).trim(),
    price:       d.price != null ? parseFloat(String(d.price)) : null,
    category:    String(d.category || 'other'),
    description: d.description || null,
    expiry_date: d.expiry_date || null,
    source:      'admin',
    status:      'approved',
    ...(submitted_by  ? { submitted_by }  : {}),
    ...(business_id   ? { business_id }   : {}),
    ...(businessMeta  ? {
      store_name: businessMeta.name,
      city:       businessMeta.city,
      latitude:   businessMeta.latitude,
      longitude:  businessMeta.longitude,
    } : {}),
  }))

  const { data, error } = await supabaseAdmin.from('deals').insert(rows).select('id')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ created: data?.length ?? 0 })
}
