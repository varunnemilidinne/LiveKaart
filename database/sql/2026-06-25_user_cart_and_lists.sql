-- ============================================================
-- User Cart Items, Grocery Lists, Savings History
-- Run in Supabase Dashboard > SQL Editor
-- ============================================================

-- 1. USER CART ITEMS
--    One row per product per user. product_id is the UUID from the products table.
-- ============================================================
CREATE TABLE IF NOT EXISTS user_cart_items (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  product_id TEXT NOT NULL,
  name       TEXT NOT NULL,
  price      NUMERIC(10,2) NOT NULL,
  original   NUMERIC(10,2) NOT NULL,
  store      TEXT NOT NULL,
  store_id   TEXT NOT NULL,
  category   TEXT,
  qty        INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, product_id)
);

ALTER TABLE user_cart_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cart_select"  ON user_cart_items;
DROP POLICY IF EXISTS "cart_insert"  ON user_cart_items;
DROP POLICY IF EXISTS "cart_update"  ON user_cart_items;
DROP POLICY IF EXISTS "cart_delete"  ON user_cart_items;

CREATE POLICY "cart_select" ON user_cart_items FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "cart_insert" ON user_cart_items FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "cart_update" ON user_cart_items FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "cart_delete" ON user_cart_items FOR DELETE USING (auth.uid() = user_id);


-- ============================================================
-- 2. USER GROCERY LISTS
--    Each list is a row with JSONB items array. list_client_id
--    is the Date.now() string generated on the client.
-- ============================================================
CREATE TABLE IF NOT EXISTS user_grocery_lists (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id        UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  list_client_id TEXT NOT NULL,
  name           TEXT NOT NULL,
  items          JSONB NOT NULL DEFAULT '[]',
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, list_client_id)
);

ALTER TABLE user_grocery_lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lists_select" ON user_grocery_lists;
DROP POLICY IF EXISTS "lists_insert" ON user_grocery_lists;
DROP POLICY IF EXISTS "lists_update" ON user_grocery_lists;
DROP POLICY IF EXISTS "lists_delete" ON user_grocery_lists;

CREATE POLICY "lists_select" ON user_grocery_lists FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "lists_insert" ON user_grocery_lists FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "lists_update" ON user_grocery_lists FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "lists_delete" ON user_grocery_lists FOR DELETE USING (auth.uid() = user_id);


-- ============================================================
-- 3. USER SAVINGS HISTORY
--    Each row is one "Save" action from the Compare tab.
--    items is a JSONB array of { name, price, tier } objects.
-- ============================================================
CREATE TABLE IF NOT EXISTS user_savings_history (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  store_id   TEXT NOT NULL,
  store_name TEXT NOT NULL,
  logo_url   TEXT,
  items      JSONB NOT NULL DEFAULT '[]',
  total      NUMERIC(10,2) NOT NULL,
  total_tier TEXT NOT NULL DEFAULT 'mid',
  saved_at   TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE user_savings_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "history_select" ON user_savings_history;
DROP POLICY IF EXISTS "history_insert" ON user_savings_history;
DROP POLICY IF EXISTS "history_delete" ON user_savings_history;

CREATE POLICY "history_select" ON user_savings_history FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "history_insert" ON user_savings_history FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "history_delete" ON user_savings_history FOR DELETE USING (auth.uid() = user_id);
