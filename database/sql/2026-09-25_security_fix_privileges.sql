-- Security fix: stop signed-in users from making themselves admin or approving
-- their own store through the Supabase REST API.
--
-- Found 2026-09-25 (read-only audit of production):
--   * role `authenticated` has UPDATE on public.users (including `role`), and the
--     policy "users_own_row" (ALL, USING id = auth.uid()) lets a user update their
--     own row. Result: PATCH /rest/v1/users?id=eq.<me> {"role":"admin"} would make
--     any shopper an admin (is_admin() and the FastAPI admin routes trust this column).
--   * role `authenticated` has INSERT/UPDATE on public.businesses (including
--     `verified`); policies "owners_insert_business" / "businesses_manage_owner"
--     only check owner_user_id. Result: a user could create an already-verified store.
-- Not exploited: the only admin is the founder's account; every store traces to an
-- admin or an approved application.
--
-- Safe for the product: no client writes these tables with the public key.
-- FastAPI connects as `postgres` (table owner) and the website uses `service_role`;
-- neither is affected by revoking from `anon` / `authenticated`.

begin;

-- users: clients may read their own row (RLS), never write it.
revoke insert, update, delete, truncate on public.users from anon, authenticated;

-- businesses: clients may read (RLS: verified, own, or admin), never write.
revoke insert, update, delete, truncate on public.businesses from anon, authenticated;

commit;

-- Verify (expect no rows):
--   select grantee, table_name, privilege_type from information_schema.role_table_grants
--   where table_schema = 'public' and table_name in ('users','businesses')
--     and grantee in ('anon','authenticated') and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE');
--
-- Roll back (restores today's behavior):
--   grant insert, update, delete, truncate on public.users, public.businesses to anon, authenticated;
