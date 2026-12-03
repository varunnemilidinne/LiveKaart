import { NextRequest } from 'next/server'
import { supabaseAdmin } from './supabase-admin'

export type BusinessSession = {
  userId: string
  businessId: string
  businessName: string
}

/**
 * Three-layer isolation:
 *   1. JWT signature verified cryptographically by Supabase — cannot be forged
 *   2. business_id looked up live from DB — never trusted from the token itself
 *   3. Every query in the calling route adds .eq('business_id', session.businessId)
 */
export async function getBusinessSession(req: NextRequest): Promise<BusinessSession | null> {
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return null

  const jwt = auth.slice(7)

  // Layer 1 — verify JWT signature and expiry via Supabase
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(jwt)
  if (error || !user) return null

  // Layer 2 — derive business_id from DB, never from the token.
  // Owners can have multiple stores; an X-Store-Id header (or ?store_id=)
  // picks one, but only from the set this owner actually owns.
  const { data: businesses } = await supabaseAdmin
    .from('businesses')
    .select('id, name')
    .eq('owner_user_id', user.id)
    .order('created_at', { ascending: true })

  if (!businesses || businesses.length === 0) return null

  const requested =
    req.headers.get('x-store-id') ??
    new URL(req.url).searchParams.get('store_id')
  const business =
    (requested && businesses.find(b => b.id === requested)) || businesses[0]

  return {
    userId: user.id,
    businessId: business.id,
    businessName: business.name,
  }
}
