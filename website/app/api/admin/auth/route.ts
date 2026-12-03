import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'

// Is the Supabase login in the Authorization header an admin (role + two-factor if enrolled)?
// Sign-in itself happens in the browser with Supabase; there is no shared password any more.
export async function GET(req: NextRequest) {
  return NextResponse.json({ authed: await isAdminAuthed(req) }, { headers: { 'Cache-Control': 'no-store' } })
}

// Sign-out: also clears the cookie the old shared-password login used to set.
export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set('lk_admin', '', { maxAge: 0, path: '/' })
  return res
}
