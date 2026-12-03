-- ============================================================
-- LiveKaart Agent Logs — Run in Supabase SQL Editor
-- Creates the agent_logs table powering the Admin → Agents dashboard
-- ============================================================

CREATE TABLE IF NOT EXISTS agent_logs (
  id             uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_name     text        NOT NULL,
  started_at     timestamptz DEFAULT now() NOT NULL,
  duration_ms    integer,
  status         text        NOT NULL DEFAULT 'success',  -- 'success' | 'error' | 'partial'
  input_count    integer     NOT NULL DEFAULT 1,
  output_count   integer     NOT NULL DEFAULT 0,
  accepted_count integer,    -- for accuracy calculation (accepted / output * 100)
  layer          integer     NOT NULL DEFAULT 1,
  error_message  text,
  metadata       jsonb       NOT NULL DEFAULT '{}'
);

-- Index for fast 28-day dashboard queries
CREATE INDEX IF NOT EXISTS agent_logs_name_time_idx ON agent_logs (agent_name, started_at DESC);
CREATE INDEX IF NOT EXISTS agent_logs_started_idx   ON agent_logs (started_at DESC);

-- Service role can write logs from the API (POST /api/log)
-- No RLS needed — this table is written server-side only and read by admin only
ALTER TABLE agent_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service role full access"
  ON agent_logs
  USING (true)
  WITH CHECK (true);
