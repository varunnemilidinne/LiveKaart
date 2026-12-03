import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Deleting a user removes ALL their traces: if they own stores, each store and
// its deals/products/favorites go too; their store applications, their own
// favorites, and the deals they submitted are cleared; then the mirror
// public.users row and finally the auth account.
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: { user }, error: fetchErr } = await supabaseAdmin.auth.admin.getUserById(params.id)
  if (fetchErr || !user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  const role = user.user_metadata?.role as string | undefined
  if (role === 'admin') return NextResponse.json({ error: 'Cannot delete admin accounts' }, { status: 403 })

  const uid = params.id
  const email = (user.email || '').trim().toLowerCase()

  // 1) Any stores this user owns — wipe the store's dependents, then the store.
  const { data: businesses } = await supabaseAdmin
    .from('businesses').select('id').eq('owner_user_id', uid)
  for (const b of (businesses || []) as { id: string }[]) {
    const { data: deals } = await supabaseAdmin.from('deals').select('id').eq('business_id', b.id)
    const dealIds = (deals || []).map((d: { id: string }) => d.id)
    if (dealIds.length) {
      await supabaseAdmin.from('favorites').delete().in('deal_id', dealIds)
      await supabaseAdmin.from('deals').delete().eq('business_id', b.id)
    }
    await supabaseAdmin.from('products').delete().eq('business_id', b.id)
    await supabaseAdmin.from('businesses').delete().eq('id', b.id)
  }

  // 2) Their store applications (so a deleted owner can re-apply cleanly).
  if (email) await supabaseAdmin.from('store_requests').delete().eq('email', email)

  // 3) Customer traces — favorites they saved, deals they submitted.
  await supabaseAdmin.from('favorites').delete().eq('user_id', uid)
  await supabaseAdmin.from('deals').delete().eq('submitted_by', uid)

  // 4) Mirror row in public.users (match by id and email to survive any drift).
  await supabaseAdmin.from('users').delete().eq('id', uid)
  if (email) await supabaseAdmin.from('users').delete().eq('email', email)

  // 5) The auth account itself.
  const { error } = await supabaseAdmin.auth.admin.deleteUser(uid)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true, stores_removed: businesses?.length || 0 })
}
