"""
Run once: creates the agent_logs table in Supabase.
  python3 database/scripts/migrate_agent_logs.py
Requires: pip install psycopg2-binary
Enter your Supabase DB password when prompted (same one used for previous migrations).
"""
import psycopg2, sys

if len(sys.argv) < 2:
    print("Usage: python3 database/scripts/migrate_agent_logs.py <db_password>")
    sys.exit(1)
password = sys.argv[1]

conn = psycopg2.connect(
    host="db.kgyeftgpyjrlsgwndglt.supabase.co",
    port=5432,
    dbname="postgres",
    user="postgres",
    password=password,
    sslmode="require",
)
cur = conn.cursor()

cur.execute("""
CREATE TABLE IF NOT EXISTS agent_logs (
  id             uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_name     text        NOT NULL,
  started_at     timestamptz DEFAULT now() NOT NULL,
  duration_ms    integer,
  status         text        DEFAULT 'success' NOT NULL,
  input_count    integer     DEFAULT 0,
  output_count   integer     DEFAULT 0,
  accepted_count integer,
  layer          integer     DEFAULT 1,
  error_message  text,
  metadata       jsonb       DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_agent_logs_name    ON agent_logs(agent_name);
CREATE INDEX IF NOT EXISTS idx_agent_logs_started ON agent_logs(started_at DESC);
""")

conn.commit()
cur.close()
conn.close()
print("agent_logs table ready.")
