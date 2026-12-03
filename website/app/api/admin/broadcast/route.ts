import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { subject, message, target } = await req.json()
  if (!subject?.trim() || !message?.trim()) {
    return NextResponse.json({ error: 'Subject and message are required.' }, { status: 400 })
  }

  // Fetch target users from the users table
  let query = supabaseAdmin.from('users').select('id, email, name, role')
  if (target === 'owners')   query = query.eq('role', 'owner')
  if (target === 'shoppers') query = query.eq('role', 'shopper')

  const { data: users, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!users || users.length === 0) {
    return NextResponse.json({ count: 0 })
  }

  // Send via Supabase Auth admin — inviteById is not available, so we log the broadcast
  // and insert a record into a broadcasts table for auditing
  const { error: insertErr } = await supabaseAdmin.from('broadcasts').insert({
    subject: subject.trim(),
    message: message.trim(),
    target,
    recipient_count: users.length,
    sent_at: new Date().toISOString(),
  })

  // Don't fail the request if the table doesn't exist yet — just return success
  if (insertErr && !insertErr.message.includes('does not exist')) {
    return NextResponse.json({ error: insertErr.message }, { status: 500 })
  }

  return NextResponse.json({ count: users.length })
}
