-- 0031: Community categorization, location, audience and tagging taxonomy.
--
-- Extends the Phase 4 community tables. It does not replace them:
--   * community_categories keeps slug as its stable key and gains an id,
--     description, icon, active flag and timestamps.
--   * communities keeps country/city/category/join_policy and gains
--     country_code, audience_description, guidelines and nullable location
--     fields for global communities.
--   * community_join_policy gains INVITE_ONLY (used by functions in 0032).
--
-- The tables are guarded so the migration can be re-run. All new link tables
-- are read-only for clients: writes go through the SECURITY DEFINER functions
-- in 0032 that check the caller's role.

-- ------------------------------------------------------------------ enums

alter type public.community_join_policy add value if not exists 'INVITE_ONLY';

-- ------------------------------------------------- extend community_categories

alter table public.community_categories
  add column if not exists id uuid not null default gen_random_uuid(),
  add column if not exists description text not null default '',
  add column if not exists icon text not null default 'folder',
  add column if not exists is_active boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists community_categories_id_unique
  on public.community_categories (id);
create index if not exists community_categories_active_idx
  on public.community_categories (is_active, sort_order);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'community_categories_description_length'
  ) then
    alter table public.community_categories
      add constraint community_categories_description_length
      check (char_length(description) <= 400);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'community_categories_icon_length'
  ) then
    alter table public.community_categories
      add constraint community_categories_icon_length
      check (char_length(btrim(icon)) between 1 and 40);
  end if;
end
$$;

drop trigger if exists community_categories_touch_updated_at on public.community_categories;
create trigger community_categories_touch_updated_at
  before update on public.community_categories
  for each row
  execute function public.touch_updated_at();

-- ------------------------------------------------------ community_subcategories

create table if not exists public.community_subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.community_categories (id) on delete cascade,
  name text not null,
  slug text not null,
  description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint community_subcategories_unique unique (category_id, slug),
  constraint community_subcategories_name_length
    check (char_length(btrim(name)) between 2 and 80),
  constraint community_subcategories_slug_format
    check (slug ~ '^[a-z0-9-]{2,50}$'),
  constraint community_subcategories_description_length
    check (char_length(description) <= 400)
);

create index if not exists community_subcategories_category_idx
  on public.community_subcategories (category_id, sort_order);
create index if not exists community_subcategories_active_idx
  on public.community_subcategories (category_id, is_active);

drop trigger if exists community_subcategories_touch_updated_at on public.community_subcategories;
create trigger community_subcategories_touch_updated_at
  before update on public.community_subcategories
  for each row
  execute function public.touch_updated_at();

-- -------------------------------------------------- extend communities table

alter table public.communities
  add column if not exists country_code text,
  add column if not exists audience_description text,
  add column if not exists guidelines text;

alter table public.communities alter column country drop not null;
alter table public.communities alter column city drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'communities_country_code_format'
  ) then
    alter table public.communities
      add constraint communities_country_code_format
      check (country_code is null or country_code ~ '^[A-Z]{2}$');
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'communities_audience_description_length'
  ) then
    alter table public.communities
      add constraint communities_audience_description_length
      check (audience_description is null or char_length(audience_description) <= 500);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'communities_guidelines_length'
  ) then
    alter table public.communities
      add constraint communities_guidelines_length
      check (guidelines is null or char_length(guidelines) <= 2000);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'communities_global_location_shape'
  ) then
    alter table public.communities
      add constraint communities_global_location_shape
      check (country is not null or (city is null and country_code is null));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'communities_country_code_needs_country'
  ) then
    alter table public.communities
      add constraint communities_country_code_needs_country
      check (country_code is null or country is not null);
  end if;
end
$$;

create index if not exists communities_country_code_idx on public.communities (country_code);
create index if not exists communities_join_policy_idx on public.communities (join_policy);

-- New columns are editable by managers only through the existing RLS policy
-- and the column-level update grant below.
grant update (
  country_code, audience_description, guidelines
) on public.communities to authenticated;

-- ------------------------------------------------ community_subcategory_links

create table if not exists public.community_subcategory_links (
  community_id uuid not null references public.communities (id) on delete cascade,
  subcategory_id uuid not null references public.community_subcategories (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (community_id, subcategory_id)
);

create index if not exists community_subcategory_links_subcategory_idx
  on public.community_subcategory_links (subcategory_id);

-- ------------------------------------------------------ community_audiences

create table if not exists public.community_audiences (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  label text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),

  constraint community_audiences_slug_format check (slug ~ '^[a-z0-9-]{2,50}$'),
  constraint community_audiences_label_length check (char_length(btrim(label)) between 2 and 80)
);

create index if not exists community_audiences_active_idx
  on public.community_audiences (is_active, sort_order);

-- -------------------------------------------------- community_audience_links

create table if not exists public.community_audience_links (
  community_id uuid not null references public.communities (id) on delete cascade,
  audience_id uuid not null references public.community_audiences (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (community_id, audience_id)
);

create index if not exists community_audience_links_audience_idx
  on public.community_audience_links (audience_id);

-- ---------------------------------------------------------- community_tags

create table if not exists public.community_tags (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),

  constraint community_tags_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$'),
  constraint community_tags_name_length check (char_length(btrim(name)) between 2 and 30)
);

-- ------------------------------------------------------ community_tag_links

create table if not exists public.community_tag_links (
  community_id uuid not null references public.communities (id) on delete cascade,
  tag_id uuid not null references public.community_tags (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (community_id, tag_id)
);

create index if not exists community_tag_links_tag_idx
  on public.community_tag_links (tag_id);

-- --------------------------------------------------- community_invitations

create table if not exists public.community_invitations (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  invited_user_id uuid not null references auth.users (id) on delete cascade,
  invited_by uuid references auth.users (id) on delete set null,
  status text not null default 'PENDING',
  created_at timestamptz not null default now(),
  responded_at timestamptz,

  constraint community_invitations_unique unique (community_id, invited_user_id),
  constraint community_invitations_status_check
    check (status in ('PENDING', 'ACCEPTED', 'DECLINED'))
);

create index if not exists community_invitations_invited_idx
  on public.community_invitations (invited_user_id, status);
create index if not exists community_invitations_community_idx
  on public.community_invitations (community_id, status);

-- ---------------------------------------------- interest-to-category mapping

-- Used only by the recommendation function. Explicit mapping keeps the
-- interest catalogue (Phase 3) independent from the category catalogue.
create table if not exists public.community_interest_map (
  interest_slug text not null references public.interests (slug) on delete cascade,
  category_slug text not null references public.community_categories (slug) on delete cascade,
  primary key (interest_slug, category_slug)
);

-- -------------------------------------------- visibility helper for links

create or replace function public.can_view_community_taxonomy(p_community uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.communities c
    where c.id = p_community
      and (
        c.visibility = 'PUBLIC'
        or public.is_community_member(c.id)
        or public.can_manage_community(c.id)
      )
  );
$$;

-- ----------------------------------------------------- row level security

alter table public.community_subcategories enable row level security;
alter table public.community_subcategory_links enable row level security;
alter table public.community_audiences enable row level security;
alter table public.community_audience_links enable row level security;
alter table public.community_tags enable row level security;
alter table public.community_tag_links enable row level security;
alter table public.community_invitations enable row level security;
alter table public.community_interest_map enable row level security;

-- Only read access is granted. No insert, update or delete grant exists for
-- any role: every write goes through a checked function in 0032.
revoke all on public.community_subcategories from anon, authenticated;
revoke all on public.community_subcategory_links from anon, authenticated;
revoke all on public.community_audiences from anon, authenticated;
revoke all on public.community_audience_links from anon, authenticated;
revoke all on public.community_tags from anon, authenticated;
revoke all on public.community_tag_links from anon, authenticated;
revoke all on public.community_invitations from anon, authenticated;
revoke all on public.community_interest_map from anon, authenticated;

grant select on public.community_subcategories to authenticated;
grant select on public.community_subcategory_links to authenticated;
grant select on public.community_audiences to authenticated;
grant select on public.community_audience_links to authenticated;
grant select on public.community_tags to authenticated;
grant select on public.community_tag_links to authenticated;
grant select on public.community_invitations to authenticated;

drop policy if exists "community_subcategories: readable" on public.community_subcategories;
create policy "community_subcategories: readable"
  on public.community_subcategories for select
  to authenticated
  using (true);

drop policy if exists "community_audiences: readable" on public.community_audiences;
create policy "community_audiences: readable"
  on public.community_audiences for select
  to authenticated
  using (true);

drop policy if exists "community_tags: readable" on public.community_tags;
create policy "community_tags: readable"
  on public.community_tags for select
  to authenticated
  using (true);

drop policy if exists "community_subcategory_links: visible" on public.community_subcategory_links;
create policy "community_subcategory_links: visible"
  on public.community_subcategory_links for select
  to authenticated
  using (public.can_view_community_taxonomy(community_id));

drop policy if exists "community_audience_links: visible" on public.community_audience_links;
create policy "community_audience_links: visible"
  on public.community_audience_links for select
  to authenticated
  using (public.can_view_community_taxonomy(community_id));

drop policy if exists "community_tag_links: visible" on public.community_tag_links;
create policy "community_tag_links: visible"
  on public.community_tag_links for select
  to authenticated
  using (public.can_view_community_taxonomy(community_id));

drop policy if exists "community_invitations: own or managed" on public.community_invitations;
create policy "community_invitations: own or managed"
  on public.community_invitations for select
  to authenticated
  using (invited_user_id = auth.uid() or public.can_manage_community(community_id));

-- community_interest_map has RLS enabled and no policy. Only SECURITY DEFINER
-- functions read it.

revoke all on function public.can_view_community_taxonomy(uuid) from public, anon;
grant execute on function public.can_view_community_taxonomy(uuid) to authenticated;

-- ------------------------------------------- taxonomy administration permission

insert into public.permissions (slug, display_name, description, module)
values (
  'communities.categories',
  'Manage community categories',
  'Create, edit, reorder and deactivate global community categories and subcategories.',
  'communities'
)
on conflict (slug) do update
set display_name = excluded.display_name,
    description = excluded.description,
    module = excluded.module;

-- Only administrators receive this permission. It is not granted to the
-- community_organiser role, because category definitions are platform data.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.slug = 'communities.categories'
where r.slug in ('admin', 'super_admin')
on conflict do nothing;
