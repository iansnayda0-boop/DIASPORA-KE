-- 0044: Restore the server-only Supabase role's database privileges.
--
-- `service_role` bypasses RLS, but it still needs SQL privileges on tables,
-- sequences, and functions exposed through PostgREST. Keep these grants scoped
-- to the trusted server key; user-scoped clients continue to use authenticated
-- grants and RLS policies. This migration changes privileges only and does not
-- alter or remove data or disable RLS.

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Future objects created by the migration-running role inherit the same
-- server-only privileges. Existing objects are covered by the grants above.
alter default privileges in schema public
  grant all privileges on tables to service_role;
alter default privileges in schema public
  grant all privileges on sequences to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;
