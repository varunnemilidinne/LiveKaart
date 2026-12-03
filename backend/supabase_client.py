import os

from supabase import Client, create_client

url: str = os.environ.get("SUPABASE_URL", "https://your-project.supabase.co").strip()
key: str = (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY") or "your-anon-key").strip()
supabase: Client = create_client(url, key)

# Service-role client — bypasses RLS and can perform auth admin operations
# (e.g. deleting an auth user). Falls back to the anon key if unset.
# New sb_secret_ key first; the legacy service-role key is only a fallback
# until it is removed from Vercel (see docs/RUNBOOK.md, key rotation).
service_key: str = (os.environ.get("SUPABASE_SECRET_KEY") or os.environ.get("SUPABASE_SERVICE_KEY") or key).strip()
supabase_admin: Client = create_client(url, service_key)
