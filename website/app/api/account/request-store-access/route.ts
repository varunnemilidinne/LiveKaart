import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { email, owner_name, store_name, address, city, state, phone, store_type, description, website, zip } = body
  if (!email) return NextResponse.json({ error: 'Email required' }, { status: 400 })

  const { error } = await supabaseAdmin.from('store_requests').insert({
    email,
    owner_name: owner_name || null,
    store_name: store_name || null,
    address:    address    || null,
    city:       city       || null,
    state:      state      || null,
    phone:      phone      || null,
    store_type: store_type || null,
    description: description || null,
    status:     'pending',
    created_at: new Date().toISOString(),
  })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
