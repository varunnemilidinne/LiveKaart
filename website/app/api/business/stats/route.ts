import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function GET(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [dealsRes, productsRes] = await Promise.all([
    supabaseAdmin
      .from('deals')
      .select('status, created_at')
      .eq('business_id', session.businessId),
    supabaseAdmin
      .from('products')
      .select('in_stock, category')
      .eq('business_id', session.businessId),
  ])

  const deals = dealsRes.data ?? []
  const products = productsRes.data ?? []

  return NextResponse.json({
    businessId: session.businessId,
    businessName: session.businessName,
    deals: {
      total: deals.length,
      approved: deals.filter(d => d.status === 'approved').length,
      pending: deals.filter(d => d.status === 'pending').length,
      expired: deals.filter(d => d.status === 'expired').length,
    },
    products: {
      total: products.length,
      in_stock: products.filter(p => p.in_stock).length,
      out_of_stock: products.filter(p => !p.in_stock).length,
    },
  })
}
