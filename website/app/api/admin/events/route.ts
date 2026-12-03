import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function GET(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const businessId = req.nextUrl.searchParams.get('business_id') ?? ''
    let q = supabaseAdmin
      .from('deals')
      .select('id, title, description, store_name, business_id, expiry_date, photo_url, status, created_at')
      .eq('category', 'event')
      .order('created_at', { ascending: false })
    if (businessId) q = q.eq('business_id', businessId)
    const { data, error } = await q
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data ?? [])
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Unknown error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await req.json()
    const insert: Record<string, any> = {
      id:          crypto.randomUUID(),
      created_at:  new Date().toISOString(),
      title:       body.title,
      category:    'event',
      description: body.description ?? null,
      store_name:  body.store_name  ?? null,
      expiry_date: body.expiry_date,
      photo_url:   body.photo_url   ?? null,
      status:      body.status      ?? 'approved',
      source:      'admin',
    }
    if (body.business_id) insert.business_id = body.business_id
    const { data, error } = await supabaseAdmin
      .from('deals')
      .insert(insert)
      .select()
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data)
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Unknown error' }, { status: 500 })
  }
}
