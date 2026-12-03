import { NextRequest } from 'next/server'
import { supabaseAdmin } from './supabase-admin'

// Admin access = a personal Supabase login whose users.role is 'admin', with two-factor (aal2)
// whenever that person has an authenticator app enrolled. Same rule as /admin/ops and the API's
// get_admin_user. The old shared ADMIN_PASSWORD is no longer accepted anywhere.
//
// The service account admin@livekaart.com (owner of admin-created content, see supabase-admin.ts)
// is never accepted as a person: its password is the old shared one.
const SERVICE_ACCOUNTS = new Set(['admin@livekaart.com'])
const TTL_MS = 60_000
const cache = new Map<string, { ok: boolean; until: number }>()

function bearer(req?: NextRequest): string {
  const h = req?.headers.get('Authorization') ?? ''
  return h.startsWith('Bearer ') ? h.slice(7).trim() : ''
}

function claim(token: string, name: string): unknown {
  // Read only after Supabase has verified the token (getUser below).
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))[name] } catch { return null }
}

async function check(token: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.auth.getUser(token)
  const user = data?.user
  if (error || !user || SERVICE_ACCOUNTS.has((user.email ?? '').toLowerCase())) return false

  const { data: row } = await supabaseAdmin.from('users').select('role').eq('id', user.id).maybeSingle()
  if (row?.role !== 'admin') return false

  const { data: mfa } = await supabaseAdmin.auth.admin.mfa.listFactors({ userId: user.id })
  const enrolled = (mfa?.factors ?? []).some((f) => f.status === 'verified')
  return !enrolled || claim(token, 'aal') === 'aal2'
}

export async function isAdminAuthed(req?: NextRequest): Promise<boolean> {
  const token = bearer(req)
  if (!token || token.split('.').length !== 3) return false
  const hit = cache.get(token)
  if (hit && hit.until > Date.now()) return hit.ok
  const ok = await check(token).catch(() => false)
  cache.set(token, { ok, until: Date.now() + TTL_MS })
  if (cache.size > 500) cache.forEach((v, k) => { if (v.until < Date.now()) cache.delete(k) })
  return ok
}
