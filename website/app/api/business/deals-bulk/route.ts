import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function POST(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { deals } = await req.json()
  if (!Array.isArray(deals) || deals.length === 0) {
    return NextResponse.json({ error: 'No deals provided' }, { status: 400 })
  }

  const { data: biz } = await supabaseAdmin
    .from('businesses')
    .select('name, city, latitude, longitude')
    .eq('id', session.businessId)
    .single()

  const defaultExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

  const rows = deals.map((d: any) => ({
    id:          randomUUID(),
    title:       String(d.title).trim(),
    price:       d.price != null ? parseFloat(String(d.price)) : null,
    category:    String(d.category || 'other'),
    description: d.description || null,
    expiry_date: d.expiry_date || defaultExpiry,
    source:      'owner',
    status:      'approved',
    submitted_by: session.userId,
    business_id:  session.businessId,
    store_name:   biz?.name ?? null,
    city:         biz?.city ?? null,
    latitude:     biz?.latitude ?? null,
    longitude:    biz?.longitude ?? null,
  }))

  const { data, error } = await supabaseAdmin.from('deals').insert(rows).select('id')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ created: data?.length ?? 0 })
}
