import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin, getAdminUserId } from '@/app/lib/supabase-admin'

export async function GET(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await supabaseAdmin
    .from('businesses')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { owner_email, owner_name, ...storeFields } = body

  let owner_user_id: string | undefined = body.owner_user_id || undefined

  // If owner email provided → try to invite, but never block store creation on failure
  if (owner_email) {
    try {
      const { data: invited, error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
        owner_email,
        {
          data: { name: owner_name || storeFields.name, role: 'owner' },
          redirectTo: 'https://livekaart.com/auth/confirmed',
        }
      )
      if (!inviteErr && invited.user) {
        owner_user_id = invited.user.id
        await supabaseAdmin.from('users').upsert({
          id: invited.user.id, email: owner_email,
          role: 'owner', name: owner_name || null,
        }, { onConflict: 'id' })
      } else if (inviteErr) {
        const { data: existing } = await supabaseAdmin
          .from('users').select('id').eq('email', owner_email).maybeSingle()
        if (existing) owner_user_id = existing.id
      }
    } catch { /* invite failed — store still saves */ }
  }

  // Always provide owner_user_id — fall back to admin user so NOT NULL constraint is satisfied
  if (!owner_user_id) {
    try { owner_user_id = await getAdminUserId() } catch {}
  }

  const insertData: Record<string, unknown> = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    ...storeFields,
  }
  if (owner_user_id) insertData.owner_user_id = owner_user_id

  const { data, error } = await supabaseAdmin
    .from('businesses')
    .insert(insertData)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
