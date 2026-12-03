-- ============================================================
-- LiveKaart — Privacy & Isolation SQL
-- Run this once in Supabase SQL editor
-- ============================================================


-- ── 1. email_opt_out column ──────────────────────────────────
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_opt_out boolean NOT NULL DEFAULT false;


-- ── 2. user_searches table ───────────────────────────────────
CREATE TABLE IF NOT EXISTS user_searches (
  id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id    uuid        REFERENCES auth.users(id) ON DELETE CASCADE,
  query      text        NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_searches_created ON user_searches(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_searches_user    ON user_searches(user_id, created_at DESC);


-- ── 3. RLS — user_searches ───────────────────────────────────
ALTER TABLE user_searches ENABLE ROW LEVEL SECURITY;

-- Drop old overly permissive policy if it exists
DROP POLICY IF EXISTS "service insert searches" ON user_searches;
DROP POLICY IF EXISTS "users read own searches"  ON user_searches;
DROP POLICY IF EXISTS "users_insert_own_searches" ON user_searches;
DROP POLICY IF EXISTS "admins_read_searches"     ON user_searches;

-- Users can only see their own search history
CREATE POLICY "users read own searches"
  ON user_searches FOR SELECT
  USING (user_id = auth.uid());

-- Users can only insert searches tied to themselves
CREATE POLICY "users_insert_own_searches"
  ON user_searches FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Users can delete their own history
CREATE POLICY "users_delete_own_searches"
  ON user_searches FOR DELETE
  USING (user_id = auth.uid());

-- Admins can read all (for analytics — uses the is_admin() function already in DB)
CREATE POLICY "admins_read_searches"
  ON user_searches FOR SELECT
  USING (is_admin());


-- ── 4. RLS — deals (write isolation) ────────────────────────
-- SELECT policy already exists (deals_select_approved).
-- Adding write isolation so direct Supabase API calls can't cross owner boundaries.

DROP POLICY IF EXISTS "owners_insert_deals" ON deals;
DROP POLICY IF EXISTS "owners_update_deals" ON deals;
DROP POLICY IF EXISTS "owners_delete_deals" ON deals;
DROP POLICY IF EXISTS "admins_all_deals"    ON deals;

-- Only the submitter can create/edit/delete their own deals
CREATE POLICY "owners_insert_deals"
  ON deals FOR INSERT
  WITH CHECK (submitted_by = auth.uid());

CREATE POLICY "owners_update_deals"
  ON deals FOR UPDATE
  USING    (submitted_by = auth.uid())
  WITH CHECK (submitted_by = auth.uid());

CREATE POLICY "owners_delete_deals"
  ON deals FOR DELETE
  USING (submitted_by = auth.uid());

-- Admins bypass everything
CREATE POLICY "admins_all_deals"
  ON deals FOR ALL
  USING (is_admin());


-- ── 5. RLS — businesses ──────────────────────────────────────
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_businesses"  ON businesses;
DROP POLICY IF EXISTS "owners_insert_business"  ON businesses;
DROP POLICY IF EXISTS "owners_update_business"  ON businesses;
DROP POLICY IF EXISTS "admins_all_businesses"   ON businesses;

-- Anyone can read verified businesses; owners can see their own pending one
CREATE POLICY "public_read_businesses"
  ON businesses FOR SELECT
  USING (verified = true OR owner_user_id = auth.uid() OR is_admin());

-- Owners can register their own business (INSERT handled by backend, but RLS as backstop)
CREATE POLICY "owners_insert_business"
  ON businesses FOR INSERT
  WITH CHECK (owner_user_id = auth.uid());

-- Owners can only update their own business
CREATE POLICY "owners_update_business"
  ON businesses FOR UPDATE
  USING    (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

-- Admins can do everything
CREATE POLICY "admins_all_businesses"
  ON businesses FOR ALL
  USING (is_admin());


-- ── 6. RLS — favorites ───────────────────────────────────────
ALTER TABLE favorites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_read_favorites"   ON favorites;
DROP POLICY IF EXISTS "users_insert_favorites" ON favorites;
DROP POLICY IF EXISTS "users_delete_favorites" ON favorites;

CREATE POLICY "users_read_favorites"
  ON favorites FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "users_insert_favorites"
  ON favorites FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "users_delete_favorites"
  ON favorites FOR DELETE
  USING (user_id = auth.uid());


-- ── 7. RLS — users (self-update) ────────────────────────────
DROP POLICY IF EXISTS "users_update_own_profile" ON users;

CREATE POLICY "users_update_own_profile"
  ON users FOR UPDATE
  USING    (id = auth.uid())
  WITH CHECK (id = auth.uid());
