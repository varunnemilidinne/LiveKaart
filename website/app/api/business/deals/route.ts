import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function GET(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('*')
    .eq('business_id', session.businessId)  // Layer 3: explicit scope
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { title, price, category, description, photo_url, expiry_date } = body

  if (!title || price == null || !category)
    return NextResponse.json({ error: 'title, price, category required' }, { status: 400 })

  const { data, error } = await supabaseAdmin
    .from('deals')
    .insert({
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      title, price, category, description, photo_url, expiry_date,
      business_id: session.businessId,
      store_name: session.businessName,
      source: 'business_portal',
      status: 'pending',
    })
    .select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
