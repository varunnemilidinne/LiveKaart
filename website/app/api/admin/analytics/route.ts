import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Rows behind /admin/analytics. Read here, behind the admin check, never while the page is built:
// a page that reads them at build time is saved as a public file.
export async function GET(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const [usersResult, { data: deals }, { data: stores }, { data: flyers }] = await Promise.all([
    supabaseAdmin.auth.admin.listUsers({ perPage: 1000 }),
    supabaseAdmin.from('deals').select('created_at, status, store_name').order('created_at', { ascending: false }),
    supabaseAdmin.from('businesses').select('created_at, name, city, verified').order('created_at', { ascending: false }),
    supabaseAdmin.from('store_flyers').select('created_at').order('created_at', { ascending: false }),
  ])
  return NextResponse.json({
    users: (usersResult.data?.users ?? []).map(u => ({ created_at: u.created_at })),   // sign-up dates only
    deals: deals ?? [], stores: stores ?? [], flyers: flyers ?? [],
  }, { headers: { 'Cache-Control': 'no-store' } })
}
