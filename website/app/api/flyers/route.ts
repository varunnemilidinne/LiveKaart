import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Always read fresh data — shopper pages must reflect owner updates immediately
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(req: NextRequest) {
  const store = req.nextUrl.searchParams.get('store') ?? ''
  const today = new Date().toISOString().split('T')[0]
  let q = supabaseAdmin
    .from('store_flyers')
    .select('*')
    .gte('valid_until', today)
    .order('valid_from', { ascending: false })
  if (store) q = q.ilike('store_name', `%${store}%`)
  const { data, error } = await q
  if (error) return NextResponse.json([], { status: 200 }) // table not yet created
  return NextResponse.json(data ?? [])
}
