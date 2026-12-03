import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// action: 'delete' removes the store (+ its deals/products); 'dismiss' clears the request.
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { action } = await req.json()
  const id = params.id

  if (action === 'dismiss') {
    const { error } = await supabaseAdmin
      .from('businesses')
      .update({ deletion_requested: false, deletion_reason: null, deletion_requested_at: null })
      .eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ status: 'dismissed' })
  }

  if (action === 'delete') {
    // Find the owner's email so we can also clear their applications, otherwise
    // a stale approved store_request would lock them out of re-applying.
    const { data: biz } = await supabaseAdmin.from('businesses').select('owner_user_id').eq('id', id).maybeSingle()
    let ownerEmail: string | null = null
    if (biz?.owner_user_id) {
      const { data: ownerRow } = await supabaseAdmin.from('users').select('email').eq('id', biz.owner_user_id).maybeSingle()
      ownerEmail = ownerRow?.email?.toLowerCase() || null
    }

    // Clear dependents first: favorites -> deals, then products, then the store.
    const { data: deals } = await supabaseAdmin.from('deals').select('id').eq('business_id', id)
    const dealIds = (deals || []).map((d: { id: string }) => d.id)
    if (dealIds.length) {
      await supabaseAdmin.from('favorites').delete().in('deal_id', dealIds)
      await supabaseAdmin.from('deals').delete().eq('business_id', id)
    }
    await supabaseAdmin.from('products').delete().eq('business_id', id)
    const { error } = await supabaseAdmin.from('businesses').delete().eq('id', id)
    if (error) return NextResponse.json({ error: `Delete failed: ${error.message}` }, { status: 500 })

    // Remove the store's applications so the owner isn't blocked from re-applying.
    if (ownerEmail) await supabaseAdmin.from('store_requests').delete().eq('email', ownerEmail)
    return NextResponse.json({ status: 'deleted' })
  }

  return NextResponse.json({ error: 'action must be delete or dismiss' }, { status: 400 })
}
