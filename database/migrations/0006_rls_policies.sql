-- 0006: Row Level Security for Phase 3 tables.
--
-- Rules:
--  * A user always reads and updates their own profile.
--  * Members read PUBLIC profiles, and MEMBERS profiles only when signed in.
--  * PRIVATE profiles are readable only by their owner.
--  * Nobody can insert, update or delete a role through the client key.
--  * Discovery queries must filter on discoverable; RLS does not replace that
--    filter, but a hidden profile is still not readable by others.

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.interests enable row level security;
alter table public.user_interests enable row level security;

-- Explicit table privileges. RLS then decides which rows are visible.
grant select, update on public.profiles to authenticated;
grant insert on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select on public.interests to anon, authenticated;
grant select, insert, delete on public.user_interests to authenticated;

-- ---------------------------------------------------------------- profiles

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "profiles: read public" on public.profiles;
create policy "profiles: read public"
  on public.profiles for select
  to anon, authenticated
  using (profile_visibility = 'PUBLIC');

drop policy if exists "profiles: read members only" on public.profiles;
create policy "profiles: read members only"
  on public.profiles for select
  to authenticated
  using (profile_visibility = 'MEMBERS');

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Insert is allowed only for the owner, and only because user_id is unique.
-- The normal path is the sign-up trigger; this policy lets the backend repair a
-- missing row without the service role key.
drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = user_id);

-- No delete policy: deleting a profile means deleting the auth user, which
-- cascades. Users cannot delete a profile row and leave an orphan account.

-- ---------------------------------------------------------------- user_roles

drop policy if exists "user_roles: read own" on public.user_roles;
create policy "user_roles: read own"
  on public.user_roles for select
  to authenticated
  using (auth.uid() = user_id);

-- Deliberately no insert, update or delete policies. A client key cannot change
-- a role. Privileged changes use the service role key on the server, or SQL.

-- ---------------------------------------------------------------- interests

drop policy if exists "interests: readable by everyone" on public.interests;
create policy "interests: readable by everyone"
  on public.interests for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------- user_interests

drop policy if exists "user_interests: read own" on public.user_interests;
create policy "user_interests: read own"
  on public.user_interests for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_interests: read for visible profiles" on public.user_interests;
create policy "user_interests: read for visible profiles"
  on public.user_interests for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.user_id = user_interests.user_id
        and p.profile_visibility in ('PUBLIC', 'MEMBERS')
    )
  );

drop policy if exists "user_interests: add own" on public.user_interests;
create policy "user_interests: add own"
  on public.user_interests for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_interests: remove own" on public.user_interests;
create policy "user_interests: remove own"
  on public.user_interests for delete
  to authenticated
  using (auth.uid() = user_id);
