-- DesiDeals — Supabase Row-Level Security policies
-- Run this once in the Supabase SQL Editor (Dashboard > SQL Editor > New query)
--
-- The app uses a FastAPI backend with a service role connection, so the backend
-- itself bypasses RLS (service key). These policies protect direct Supabase
-- client calls (e.g., if you ever let mobile call Supabase directly) and
-- provide defence-in-depth.

-- ── Enable RLS on all tables ──────────────────────────────────────────────

ALTER TABLE users      ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE deals      ENABLE ROW LEVEL SECURITY;
ALTER TABLE favorites  ENABLE ROW LEVEL SECURITY;

-- ── users ─────────────────────────────────────────────────────────────────
-- Users can read their own row; nobody else can.

DROP POLICY IF EXISTS "users: read own" ON users;
CREATE POLICY "users: read own"
  ON users FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "users: update own" ON users;
CREATE POLICY "users: update own"
  ON users FOR UPDATE
  USING (auth.uid() = id);

-- Backend service key handles INSERT (on first login) and DELETE (account deletion).

-- ── businesses ────────────────────────────────────────────────────────────
-- Everyone can read verified businesses (store directory).
-- Only the owning user can insert/update their own business.

DROP POLICY IF EXISTS "businesses: public read" ON businesses;
CREATE POLICY "businesses: public read"
  ON businesses FOR SELECT
  USING (verified = TRUE);

DROP POLICY IF EXISTS "businesses: owner write" ON businesses;
CREATE POLICY "businesses: owner write"
  ON businesses FOR INSERT
  WITH CHECK (auth.uid() = owner_user_id);

DROP POLICY IF EXISTS "businesses: owner update" ON businesses;
CREATE POLICY "businesses: owner update"
  ON businesses FOR UPDATE
  USING (auth.uid() = owner_user_id);

-- ── deals ─────────────────────────────────────────────────────────────────
-- Approved deals are public. Owners can see/edit only their own deals.
-- Coordinates (latitude/longitude) are stripped in the API layer (DealPublic),
-- not at the DB level, because the backend needs them for internal use.

DROP POLICY IF EXISTS "deals: public read approved" ON deals;
CREATE POLICY "deals: public read approved"
  ON deals FOR SELECT
  USING (status = 'approved');

DROP POLICY IF EXISTS "deals: owner insert" ON deals;
CREATE POLICY "deals: owner insert"
  ON deals FOR INSERT
  WITH CHECK (auth.uid() = submitted_by);

DROP POLICY IF EXISTS "deals: owner update" ON deals;
CREATE POLICY "deals: owner update"
  ON deals FOR UPDATE
  USING (auth.uid() = submitted_by);

DROP POLICY IF EXISTS "deals: owner delete" ON deals;
CREATE POLICY "deals: owner delete"
  ON deals FOR DELETE
  USING (auth.uid() = submitted_by);

-- ── favorites ─────────────────────────────────────────────────────────────
-- Users can only see/manage their own favorites.

DROP POLICY IF EXISTS "favorites: read own" ON favorites;
CREATE POLICY "favorites: read own"
  ON favorites FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "favorites: insert own" ON favorites;
CREATE POLICY "favorites: insert own"
  ON favorites FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "favorites: delete own" ON favorites;
CREATE POLICY "favorites: delete own"
  ON favorites FOR DELETE
  USING (auth.uid() = user_id);
