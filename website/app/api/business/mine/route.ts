import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function GET(req: NextRequest) {
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const jwt = auth.slice(7)
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(jwt)
  if (error || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: businesses, error: bizErr } = await supabaseAdmin
    .from('businesses')
    .select('*')
    .eq('owner_user_id', user.id)
    .order('name')

  if (bizErr || !businesses || businesses.length === 0)
    return NextResponse.json({ detail: 'Store not found' }, { status: 404 })

  return NextResponse.json(businesses)
}
