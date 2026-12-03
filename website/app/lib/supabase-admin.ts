import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://kgyeftgpyjrlsgwndglt.supabase.co'

// Created on first use, not at import: a build has to load every route, and Preview builds (Dependabot PRs)
// deliberately do not carry the secret key. Production still fails at build if the key is missing.
const adminKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
if (process.env.VERCEL_ENV === 'production' && !adminKey()) throw new Error('supabaseKey is required.')

let _client: SupabaseClient | null = null
function adminClient(): SupabaseClient {
  // New sb_secret_ key first; the legacy service-role key is only a fallback
  // until it is removed from Vercel (see docs/RUNBOOK.md, key rotation).
  _client ??= createClient(SUPABASE_URL, adminKey()!, { auth: { autoRefreshToken: false, persistSession: false } })
  return _client
}

export const supabaseAdmin = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = adminClient()
    const value = Reflect.get(client, prop, client)
    return typeof value === 'function' ? value.bind(client) : value
  },
})

let _adminUserId: string | null = null

export async function getAdminUserId(): Promise<string> {
  if (_adminUserId) return _adminUserId
  const { data } = await supabaseAdmin
    .from('users').select('id').eq('email', 'admin@livekaart.com').maybeSingle()
  if (data?.id) { _adminUserId = data.id as string; return _adminUserId }

  const { data: auth } = await supabaseAdmin.auth.admin.createUser({
    email: 'admin@livekaart.com',
    password: process.env.ADMIN_PASSWORD!,
    email_confirm: true,
    user_metadata: { name: 'Admin', role: 'admin' },
  })
  if (!auth.user) throw new Error('Failed to create admin user')
  await supabaseAdmin.from('users').insert({
    id: auth.user.id, email: 'admin@livekaart.com', name: 'Admin', role: 'admin',
  })
  _adminUserId = auth.user.id
  return _adminUserId
}
