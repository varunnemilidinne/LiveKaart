-- ============================================================
-- LiveKaart Intelligence Layer — Run in Supabase SQL Editor
-- Adds: chat sessions (multi-turn memory) + shopping list
-- ============================================================

-- ── 1. Chat sessions ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chat_sessions (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     uuid        REFERENCES auth.users(id) ON DELETE CASCADE,
  messages    jsonb       NOT NULL DEFAULT '[]',
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users read own sessions"
  ON chat_sessions FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "users insert own sessions"
  ON chat_sessions FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "users update own sessions"
  ON chat_sessions FOR UPDATE USING (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "users delete own sessions"
  ON chat_sessions FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS chat_sessions_user_idx ON chat_sessions(user_id, updated_at DESC);

-- ── 2. Shopping list ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS shopping_list (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item        text        NOT NULL,
  store       text,
  deal_id     uuid        REFERENCES deals(id) ON DELETE SET NULL,
  checked     boolean     NOT NULL DEFAULT false,
  created_at  timestamptz DEFAULT now()
);

ALTER TABLE shopping_list ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users manage own list"
  ON shopping_list FOR ALL USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS shopping_list_user_idx ON shopping_list(user_id, checked, created_at DESC);

-- ── 3. Auto-update updated_at on chat_sessions ──────────────
CREATE OR REPLACE FUNCTION update_chat_session_timestamp()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chat_sessions_updated_at ON chat_sessions;
CREATE TRIGGER chat_sessions_updated_at
  BEFORE UPDATE ON chat_sessions
  FOR EACH ROW EXECUTE FUNCTION update_chat_session_timestamp();
