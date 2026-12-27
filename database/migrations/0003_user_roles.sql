-- 0003: One role per user.
--
-- The role lives in its own table, not on the profile row. Users can never
-- write to this table: there is no insert, update or delete policy for the
-- client roles (see 0006). Only the sign-up trigger and the service role can
-- create or change a role. This blocks privilege escalation.

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'DIASPORA_MEMBER',
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id)
);

create index if not exists user_roles_role_idx on public.user_roles (role);
