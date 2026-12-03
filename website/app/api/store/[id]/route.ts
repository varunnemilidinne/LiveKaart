import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Always read fresh data — shopper pages must reflect owner updates immediately
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  const { id } = params

  const { data: biz, error } = await supabaseAdmin
    .from('businesses')
    .select('id, name, address, city, phone, logo_url, store_type, verified, latitude, longitude, owner_user_id')
    .eq('id', id)
    .single()

  if (error || !biz) {
    return NextResponse.json({ error: 'Store not found' }, { status: 404 })
  }

  // Get owner's metadata (hours, website, desc) — stored in Supabase auth user_metadata
  let website: string | null = null
  let desc: string | null = null
  let hours: any = null
  if (biz.owner_user_id) {
    try {
      const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(biz.owner_user_id)
      if (user?.user_metadata) {
        website = user.user_metadata.store_website || null
        desc    = user.user_metadata.store_desc    || null
        hours   = user.user_metadata.store_hours   || null
      }
    } catch {}
  }

  // Active deals — union of business_id and store_name to catch admin-posted deals
  const today = new Date().toISOString().split('T')[0]
  const [{ data: dealsByBizId }, { data: dealsByName }] = await Promise.all([
    supabaseAdmin.from('deals')
      .select('id, title, price, original_price, category, description, photo_url, expiry_date')
      .eq('business_id', id).eq('status', 'approved').gte('expiry_date', today),
    supabaseAdmin.from('deals')
      .select('id, title, price, original_price, category, description, photo_url, expiry_date')
      .eq('store_name', biz.name).eq('status', 'approved').gte('expiry_date', today),
  ])
  const dealMap = new Map<string, any>()
  for (const d of [...(dealsByBizId ?? []), ...(dealsByName ?? [])]) dealMap.set(d.id, d)
  const deals = Array.from(dealMap.values()).sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title))

  // Gallery photos
  const prefix = `store-gallery/${id}/`
  const { data: photoFiles } = await supabaseAdmin.storage.from('deal-photos').list(prefix)
  const photos = (photoFiles ?? [])
    .filter(f => f.name !== '.emptyFolderPlaceholder')
    .map(f => {
      const path = `${prefix}${f.name}`
      const { data: { publicUrl } } = supabaseAdmin.storage.from('deal-photos').getPublicUrl(path)
      return publicUrl
    })

  // Category cover photos (special hidden records)
  const { data: coverRows } = await supabaseAdmin
    .from('products')
    .select('category, photo_url')
    .eq('business_id', id)
    .eq('name', '__cover__')
    .not('photo_url', 'is', null)

  const category_covers: Record<string, string> = {}
  for (const c of coverRows || []) {
    category_covers[c.category] = c.photo_url
  }

  // Products: union of both business_id and store_name queries to catch all cases
  const [{ data: byBizId }, { data: byStoreName }] = await Promise.all([
    supabaseAdmin
      .from('products')
      .select('id, name, category, price, brand, unit, photo_url, in_stock, business_id')
      .eq('business_id', id)
      .eq('in_stock', true)
      .neq('name', '__cover__'),
    supabaseAdmin
      .from('products')
      .select('id, name, category, price, brand, unit, photo_url, in_stock, business_id')
      .eq('store_name', biz.name)
      .eq('in_stock', true)
      .neq('name', '__cover__'),
  ])

  const productMap = new Map<string, any>()
  for (const p of [...(byBizId ?? []), ...(byStoreName ?? [])]) {
    productMap.set(p.id, p)
  }
  const products = Array.from(productMap.values())
    .sort((a: any, b: any) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))

  // Self-heal: backfill correct business_id for any mislinked products
  const needsRepair = products.filter((p: any) => p.business_id !== id)
  if (needsRepair.length > 0) {
    supabaseAdmin.from('products').update({ business_id: id }).in('id', needsRepair.map((p: any) => p.id)).then()
  }

  return NextResponse.json(
    {
      store: {
        id:         biz.id,
        name:       biz.name,
        address:    biz.address,
        city:       biz.city,
        phone:      biz.phone,
        logo_url:   biz.logo_url,
        store_type: biz.store_type,
        verified:   biz.verified,
      },
      website,
      desc,
      hours,
      deals:           deals    ?? [],
      photos,
      products:        products ?? [],
      category_covers,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
