import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Always read fresh data — shopper pages must reflect owner updates immediately
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabaseAdmin
    .from('products')
    .select('*')
    .eq('business_id', session.businessId)   // Layer 3: explicit scope
    .order('category').order('name')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { name, category, price, description, brand, unit, photo_url, in_stock } = body

  if (!name || !category || price == null)
    return NextResponse.json({ error: 'name, category, price required' }, { status: 400 })

  const { data, error } = await supabaseAdmin
    .from('products')
    .upsert(
      {
        store_name: session.businessName,
        business_id: session.businessId,  // forced from session — client cannot override this
        name, category, price, description, brand, unit, photo_url,
        in_stock: in_stock ?? true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'store_name,name,category', ignoreDuplicates: false }
    )
    .select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Products are catalog items only. Deals are posted deliberately by the owner
  // (via Add Deal / Scan Flyer) — adding a product must NOT create a deal.
  return NextResponse.json(data)
}
