import { NextResponse } from 'next/server'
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

export async function GET() {
  const { data, error } = await supabaseAdmin
    .from('businesses')
    .select('id, name, address, city, latitude, longitude, logo_url, verified, created_at, store_type, phone')
    .eq('verified', true)
    .order('name')
  if (error) return NextResponse.json([], { status: 200, headers: CORS })
  return NextResponse.json(data ?? [], { headers: CORS })
}
