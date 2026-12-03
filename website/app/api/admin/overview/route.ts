import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Numbers behind the /admin dashboard. Read here, behind the admin check, never while the page is built:
// a page that reads them at build time is saved as a public file.
export async function GET(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const [{ count: storeCount }, { count: dealCount }, usersResult, { data: recentDeals }, { data: recentStores }] = await Promise.all([
    supabaseAdmin.from('businesses').select('id', { count: 'exact' }),
    supabaseAdmin.from('deals').select('id', { count: 'exact' }),
    supabaseAdmin.auth.admin.listUsers({ perPage: 1000 }),
    supabaseAdmin.from('deals').select('id, title, price, status, created_at, store_name').order('created_at', { ascending: false }).limit(5),
    supabaseAdmin.from('businesses').select('id, name, city, verified, created_at').order('created_at', { ascending: false }).limit(5),
  ])
  return NextResponse.json({
    storeCount: storeCount ?? 0, dealCount: dealCount ?? 0, userCount: usersResult.data?.users.length ?? 0,
    recentDeals: recentDeals ?? [], recentStores: recentStores ?? [],
  }, { headers: { 'Cache-Control': 'no-store' } })
}
