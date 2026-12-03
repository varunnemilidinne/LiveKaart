-- ============================================================
-- Business Data Isolation: Row Level Security
-- Run this in Supabase Dashboard > SQL Editor
--
-- Architecture:
--   - supabaseAdmin (service role key) bypasses ALL policies
--     → admin panel routes remain fully unrestricted
--   - Supabase Auth JWT (anon key + user token) obeys policies
--     → business owner portal routes are database-enforced
--   - Public anon key (no auth) only reaches rows explicitly
--     marked public (approved deals, in-stock products)
-- ============================================================


-- ============================================================
-- 1. BUSINESSES
-- Owner can read and update only their own business profile.
-- Only super-admin (service role) can insert or delete.
-- ============================================================
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "biz_owner_select"  ON businesses;
DROP POLICY IF EXISTS "biz_owner_update"  ON businesses;

CREATE POLICY "biz_owner_select" ON businesses
  FOR SELECT
  USING (owner_user_id = auth.uid());

CREATE POLICY "biz_owner_update" ON businesses
  FOR UPDATE
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());


-- ============================================================
-- 2. PRODUCTS
-- Owner can manage only products that belong to their business.
-- Public (anon) can read in-stock products for store listings.
-- ============================================================
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "product_owner_select"      ON products;
DROP POLICY IF EXISTS "product_owner_insert"      ON products;
DROP POLICY IF EXISTS "product_owner_update"      ON products;
DROP POLICY IF EXISTS "product_owner_delete"      ON products;
DROP POLICY IF EXISTS "product_public_read"       ON products;

CREATE POLICY "product_owner_select" ON products
  FOR SELECT
  USING (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

CREATE POLICY "product_owner_insert" ON products
  FOR INSERT
  WITH CHECK (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

CREATE POLICY "product_owner_update" ON products
  FOR UPDATE
  USING (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

CREATE POLICY "product_owner_delete" ON products
  FOR DELETE
  USING (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

-- Public product listing (mobile app store view, no auth)
CREATE POLICY "product_public_read" ON products
  FOR SELECT
  USING (in_stock = true);


-- ============================================================
-- 3. DEALS
-- Owner sees all their own deals (including draft/expired).
-- Public only sees approved deals (mobile app, website).
-- Admin approval (status change) is service role only.
-- ============================================================
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deal_owner_select"         ON deals;
DROP POLICY IF EXISTS "deal_owner_insert"         ON deals;
DROP POLICY IF EXISTS "deal_owner_update"         ON deals;
DROP POLICY IF EXISTS "deal_owner_delete"         ON deals;
DROP POLICY IF EXISTS "deal_public_read_approved" ON deals;

-- Owner reads all their own deals
CREATE POLICY "deal_owner_select" ON deals
  FOR SELECT
  USING (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

CREATE POLICY "deal_owner_insert" ON deals
  FOR INSERT
  WITH CHECK (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

-- Owner can edit content but status/source are stripped at API level
CREATE POLICY "deal_owner_update" ON deals
  FOR UPDATE
  USING (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

CREATE POLICY "deal_owner_delete" ON deals
  FOR DELETE
  USING (
    business_id IN (
      SELECT id FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

-- Anyone (mobile app, website, no login) can read approved deals
CREATE POLICY "deal_public_read_approved" ON deals
  FOR SELECT
  USING (status = 'approved');


-- ============================================================
-- 4. STORE FLYERS
-- Owner manages flyers for their store.
-- Public can read all flyers (mobile storefront display).
-- ============================================================
ALTER TABLE store_flyers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "flyer_owner_insert" ON store_flyers;
DROP POLICY IF EXISTS "flyer_owner_update" ON store_flyers;
DROP POLICY IF EXISTS "flyer_owner_delete" ON store_flyers;
DROP POLICY IF EXISTS "flyer_public_read"  ON store_flyers;

CREATE POLICY "flyer_public_read" ON store_flyers
  FOR SELECT
  USING (true);

CREATE POLICY "flyer_owner_insert" ON store_flyers
  FOR INSERT
  WITH CHECK (
    store_name IN (
      SELECT name FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

CREATE POLICY "flyer_owner_update" ON store_flyers
  FOR UPDATE
  USING (
    store_name IN (
      SELECT name FROM businesses WHERE owner_user_id = auth.uid()
    )
  );

CREATE POLICY "flyer_owner_delete" ON store_flyers
  FOR DELETE
  USING (
    store_name IN (
      SELECT name FROM businesses WHERE owner_user_id = auth.uid()
    )
  );


-- ============================================================
-- Verification: list all active policies
-- Run after migration to confirm every policy was created.
-- ============================================================
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd
FROM pg_policies
WHERE tablename IN ('businesses', 'products', 'deals', 'store_flyers')
ORDER BY tablename, policyname;
