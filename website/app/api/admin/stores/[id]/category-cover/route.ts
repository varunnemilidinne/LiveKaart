import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { category, coverUrl } = await req.json()
  if (!category || !coverUrl) return NextResponse.json({ error: 'category and coverUrl required' }, { status: 400 })

  const businessId = params.id

  // Get business name (required by products table NOT NULL constraint)
  const { data: biz, error: bizErr } = await supabaseAdmin
    .from('businesses')
    .select('name')
    .eq('id', businessId)
    .single()

  if (bizErr || !biz) return NextResponse.json({ error: 'Store not found' }, { status: 404 })

  // Upsert a hidden cover record (in_stock=false keeps it off the public catalog)
  const { error } = await supabaseAdmin
    .from('products')
    .upsert(
      {
        store_name:  biz.name,
        business_id: businessId,
        name:        '__cover__',
        category,
        photo_url:   coverUrl,
        price:       0,
        in_stock:    false,
        updated_at:  new Date().toISOString(),
      },
      { onConflict: 'store_name,name,category', ignoreDuplicates: false }
    )

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Return the full updated covers map for this store
  const { data: covers } = await supabaseAdmin
    .from('products')
    .select('category, photo_url')
    .eq('business_id', businessId)
    .eq('name', '__cover__')
    .not('photo_url', 'is', null)

  const category_covers: Record<string, string> = {}
  for (const c of covers || []) {
    category_covers[c.category] = c.photo_url
  }

  return NextResponse.json({ ok: true, category_covers })
}
