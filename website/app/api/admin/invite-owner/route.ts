import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import { isAdminAuthed } from '@/app/lib/admin-auth'


export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { email, store_name } = await req.json()
  if (!email) return NextResponse.json({ error: 'Email required' }, { status: 400 })

  const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
    data: { role: 'owner', store: store_name ?? '' },
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://livekaart.com'}/store-portal`,
  })

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  // Upsert into users table
  await supabaseAdmin.from('users').upsert({
    id: data.user.id,
    email: data.user.email,
    role: 'owner',
    name: store_name ?? '',
  }, { onConflict: 'id' })

  return NextResponse.json({ ok: true, email: data.user.email })
}
