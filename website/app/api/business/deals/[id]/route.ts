import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Ownership proof
  const { data: existing } = await supabaseAdmin
    .from('deals')
    .select('id, business_id')
    .eq('id', params.id)
    .eq('business_id', session.businessId)
    .maybeSingle()

  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  // Strip fields a business owner is never allowed to set
  const { business_id: _b, status: _s, source: _src, submitted_by: _sub, store_name: _sn, ...safeBody } = body

  // Any edit resets to pending — must be re-approved by admin
  const { data, error } = await supabaseAdmin
    .from('deals')
    .update({ ...safeBody, status: 'pending', updated_at: new Date().toISOString() })
    .eq('id', params.id)
    .select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Ownership proof before delete
  const { data: existing } = await supabaseAdmin
    .from('deals')
    .select('id, business_id')
    .eq('id', params.id)
    .eq('business_id', session.businessId)
    .maybeSingle()

  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { error } = await supabaseAdmin.from('deals').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
