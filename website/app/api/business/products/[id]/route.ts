import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import { removeProductDeal } from '@/app/lib/sync-product-deal'

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Ownership proof: row must exist AND belong to this business
  const { data: existing } = await supabaseAdmin
    .from('products')
    .select('id, business_id')
    .eq('id', params.id)
    .eq('business_id', session.businessId)
    .maybeSingle()

  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  // Strip any attempt to reassign ownership
  const { business_id: _b, store_name: _s, ...safeBody } = body

  const { data, error } = await supabaseAdmin
    .from('products')
    .update({ ...safeBody, updated_at: new Date().toISOString() })
    .eq('id', params.id)
    .select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Editing a product (name, price, stock, "Update Prices from Photo") updates
  // the catalog only — it must NOT create or touch deals.
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Ownership proof before delete
  const { data: product } = await supabaseAdmin
    .from('products')
    .select('id, store_name, name, business_id')
    .eq('id', params.id)
    .eq('business_id', session.businessId)
    .maybeSingle()

  if (!product) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { error } = await supabaseAdmin.from('products').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  removeProductDeal(product.store_name, product.name)
  return NextResponse.json({ ok: true })
}
