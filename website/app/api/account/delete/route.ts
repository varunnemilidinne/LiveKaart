import { NextRequest, NextResponse } from 'next/server'

const API = process.env.BACKEND_URL ?? 'https://api.livekaart.com'

// Single deletion codepath: the FastAPI backend owns account deletion
// (app rows + auth user). It verifies the JWT itself, so we just forward.
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const res = await fetch(`${API}/users/me`, {
    method: 'DELETE',
    headers: { Authorization: authHeader },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return NextResponse.json({ error: data?.detail ?? 'Deletion failed' }, { status: res.status })
  }
  return NextResponse.json({ ok: true })
}
