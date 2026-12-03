import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://kgyeftgpyjrlsgwndglt.supabase.co'
// Publishable key (public by design; row-level security protects data). Replaced the legacy JWT anon key
// so legacy keys, including the leaked legacy service-role key, can be turned off.
const SUPABASE_ANON_KEY = 'sb_publishable_n-E9YyhX4h3AZ5Q0ulAcKg_TAkwH5Nq'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
