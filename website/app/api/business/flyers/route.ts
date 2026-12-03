import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function GET(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabaseAdmin
    .from('store_flyers')
    .select('*')
    .eq('store_name', session.businessName)  // scoped to their store only
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { title, image_url, valid_from, valid_until } = body

  if (!image_url || !valid_from || !valid_until)
    return NextResponse.json({ error: 'image_url, valid_from, valid_until required' }, { status: 400 })

  const { data, error } = await supabaseAdmin
    .from('store_flyers')
    .insert({
      store_name: session.businessName,  // forced from session
      title: title || `${session.businessName} Weekly Ad`,
      image_url, valid_from, valid_until,
    })
    .select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
