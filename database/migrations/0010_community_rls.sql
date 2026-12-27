-- 0010: Row Level Security and table privileges for Phase 4.
--
-- The API talks to PostgREST with the signed-in user's token, so these policies
-- are the real boundary. RLS is not disabled anywhere.
--
-- Clients may:
--   * read communities;
--   * update the editable columns of a community they manage;
--   * read their own membership row.
-- Clients may NOT:
--   * insert a community (use create_community, which also creates the owner);
--   * change member_count, created_by or slug;
--   * insert or change a membership directly (use the workflow functions).

alter table public.communities enable row level security;
alter table public.community_memberships enable row level security;
alter table public.community_categories enable row level security;

-- ------------------------------------------------------------- privileges

revoke all on public.communities from anon;
revoke all on public.community_memberships from anon;

grant select on public.communities to authenticated;

-- Column-level grant: a PATCH can change these ten columns and nothing else.
grant update (
  name, description, country, city, category, visibility, join_policy,
  avatar_path, cover_path, updated_at
) on public.communities to authenticated;

grant select on public.community_memberships to authenticated;

grant select on public.community_categories to anon, authenticated;

-- ------------------------------------------------------ communities policies

drop policy if exists "communities: read signed in" on public.communities;
create policy "communities: read signed in"
  on public.communities for select
  to authenticated
  using (true);

drop policy if exists "communities: update by managers" on public.communities;
create policy "communities: update by managers"
  on public.communities for update
  to authenticated
  using (public.can_manage_community(id))
  with check (public.can_manage_community(id));

-- No insert, delete or select-for-anon policy. Community creation goes through
-- public.create_community(); deletion is not a Phase 4 feature.

-- ------------------------------------------------------ membership policies

-- A member may read their own row, including a pending request. Other rows are
-- returned only through public.list_community_members(), which checks that the
-- caller is allowed to see the list.
drop policy if exists "memberships: read own" on public.community_memberships;
create policy "memberships: read own"
  on public.community_memberships for select
  to authenticated
  using (auth.uid() = user_id);

-- No insert, update or delete policy on purpose. Every state change goes
-- through the functions in 0009, which check the caller's real role.

-- ------------------------------------------------------ categories policies

drop policy if exists "community_categories: readable" on public.community_categories;
create policy "community_categories: readable"
  on public.community_categories for select
  to anon, authenticated
  using (true);
