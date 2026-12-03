import { NextRequest, NextResponse, after } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import { reportSearch } from '@/app/lib/ops-search'

// Always read fresh data — shopper pages must reflect owner updates immediately
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(req: NextRequest) {
  const t0 = Date.now()
  const q = new URL(req.url).searchParams.get('q')?.trim()
  if (!q || q.length < 2) return NextResponse.json({ products: [], deals: [] })

  const today = new Date().toISOString().split('T')[0]
  const pattern = `%${q}%`

  const timed = async <T,>(p: PromiseLike<T>): Promise<[T, number]> => { const s = Date.now(); const r = await p; return [r, Date.now() - s] }
  const [[{ data: products }, productsMs], [{ data: deals }, dealsMs]] = await Promise.all([
    timed(supabaseAdmin
      .from('products')
      .select('id, name, price, unit, photo_url, business_id')
      .eq('in_stock', true)
      .neq('name', '__cover__')
      .ilike('name', pattern)
      .order('name')
      .limit(16)),
    timed(supabaseAdmin
      .from('deals')
      .select('id, title, price, original_price, category, store_name, business_id, photo_url')
      .eq('status', 'approved')
      .gte('expiry_date', today)
      .ilike('title', pattern)
      .limit(4)),
  ])

  const bizIds = [
    ...(products ?? []).map((p: any) => p.business_id),
    ...(deals ?? []).map(d => d.business_id),
  ].filter(Boolean)
  const uniqueBizIds = Array.from(new Set(bizIds))

  const tStores = Date.now()
  const { data: stores } = uniqueBizIds.length > 0
    ? await supabaseAdmin.from('businesses').select('id, name, logo_url').in('id', uniqueBizIds)
    : { data: [] }
  const storesMs = Date.now() - tStores
  const storeMap = new Map((stores ?? []).map((s: any) => [s.id, s]))
  // Products whose store was deleted are not shown (16 fetched so 8 remain after this)
  const liveProducts = (products ?? []).filter((p: any) => storeMap.has(p.business_id)).slice(0, 8)
  const pf = liveProducts.length, df = (deals ?? []).length
  after(() => reportSearch(req, { ms: Date.now() - t0, results: pf + df, pf, df,
    products_ms: productsMs, deals_ms: dealsMs, stores_ms: storesMs, q: q.slice(0, 120) }))

  return NextResponse.json({
    products: liveProducts.map((p: any) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      unit: p.unit,
      photo_url: p.photo_url,
      business_id: p.business_id,
      store_name: storeMap.get(p.business_id)?.name ?? 'Unknown',
    })),
    deals: (deals ?? []).map((d: any) => ({
      id: d.id,
      title: d.title,
      price: d.price,
      original_price: d.original_price,
      category: d.category,
      photo_url: d.photo_url,
      business_id: d.business_id,
      store_name: storeMap.get(d.business_id)?.name ?? d.store_name ?? 'Unknown',
    })),
  })
}
