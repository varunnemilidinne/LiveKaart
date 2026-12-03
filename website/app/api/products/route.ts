import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Always read fresh data — shopper pages must reflect owner updates immediately
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const CORS = {
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function GET(req: NextRequest) {
  const store      = req.nextUrl.searchParams.get('store')       ?? ''
  const businessId = req.nextUrl.searchParams.get('business_id') ?? ''
  const category   = req.nextUrl.searchParams.get('category')    ?? ''

  if (!store && !businessId) return NextResponse.json([], { status: 200, headers: CORS })

  if (businessId) {
    const [{ data: byName }, { data: byBizId }] = await Promise.all([
      store
        ? supabaseAdmin.from('products').select('*').ilike('store_name', `%${store}%`).eq('in_stock', true)
        : Promise.resolve({ data: [] as any[] }),
      supabaseAdmin.from('products').select('*').eq('business_id', businessId).eq('in_stock', true),
    ])
    const map = new Map<string, any>()
    for (const p of [...(byName ?? []), ...(byBizId ?? [])]) map.set(p.id, p)
    const merged = Array.from(map.values()).sort((a, b) =>
      (a.category ?? '').localeCompare(b.category ?? '') || (a.name ?? '').localeCompare(b.name ?? ''))
    return NextResponse.json(merged, { headers: CORS })
  }

  let q = supabaseAdmin
    .from('products')
    .select('*')
    .ilike('store_name', `%${store}%`)
    .eq('in_stock', true)
    .order('category')
    .order('name')
  if (category) q = q.eq('category', category)
  const { data, error } = await q
  if (error) return NextResponse.json([], { status: 200, headers: CORS })
  return NextResponse.json(data ?? [], { headers: CORS })
}
