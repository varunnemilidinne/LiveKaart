import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json()
  const { title, description, price, original_price, category, business_id, store_name, city, expiry_date, photo_url, status } = body
  const { data, error } = await supabaseAdmin
    .from('deals')
    .update({ title, description: description ?? null, price: price ?? null, original_price: original_price ? parseFloat(original_price) : null, category, business_id: business_id || null, store_name: store_name || null, city: city || null, expiry_date: expiry_date || null, photo_url: photo_url || null, status })
    .eq('id', params.id).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { error } = await supabaseAdmin.from('deals').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
