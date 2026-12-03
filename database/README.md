# Database

Supabase project `kgyeftgpyjrlsgwndglt` (Postgres, Auth, Storage).

Schema for the API models is managed with Alembic (`backend/alembic/`). Everything
else, such as row-level security, grants, and tables used only by the website or
monitoring, lives in `sql/` as apply-once scripts. Run a script in the Supabase SQL
editor, then record it in the table below.

| Script | Purpose | Applied to production |
|---|---|---|
| `2026-06-11_rls_base_policies.sql` | Original row-level security policies | Not verified |
| `2026-06-17_privacy_isolation.sql` | Owner and shopper data isolation | Not verified |
| `2026-06-17_intelligence_layer.sql` | Chat sessions and AI tables | Not verified |
| `2026-06-18_rls_business_isolation.sql` | Business data isolation policies | Not verified |
| `2026-06-23_agent_logs.sql` | `agent_logs` table | Table exists; RLS on with no policies (private) |
| `2026-06-25_user_cart_and_lists.sql` | Cart items, grocery lists, savings history | Not verified |
| `2026-09-25_ops_monitoring.sql` | `ops_events`, `ops_snapshots`, `ops_test_results`, `ops_kv` | Yes, 2026-09-25 |
| `2026-09-25_security_fix_privileges.sql` | Revoke client write grants on `users` and `businesses` | Yes, verified 2026-09-25 |

Rules:
- Scripts must be safe to re-run (`if not exists`, `drop policy if exists`).
- New scripts are named `YYYY-MM-DD_short_name.sql`.
- Never put connection strings or keys in this folder.

`scripts/migrate_agent_logs.py` applies the agent_logs script over a direct
connection. It takes the password as an argument; do not save it anywhere.
