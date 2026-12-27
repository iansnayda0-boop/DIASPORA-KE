-- 0008: Community schema (Phase 4, Stage 4.2).
--
-- Creates the category catalogue, the communities table and the membership
-- table. Nothing here replaces a Phase 3 table. Every statement is guarded so
-- the migration can be re-run.

-- ------------------------------------------------------------------ enums

do $$
begin
  if not exists (select 1 from pg_type where typname = 'community_visibility') then
    create type public.community_visibility as enum ('PUBLIC', 'PRIVATE');
  end if;

  if not exists (select 1 from pg_type where typname = 'community_join_policy') then
    create type public.community_join_policy as enum ('OPEN', 'APPROVAL');
  end if;

  if not exists (select 1 from pg_type where typname = 'membership_role') then
    create type public.membership_role as enum ('OWNER', 'ORGANISER', 'MEMBER');
  end if;

  if not exists (select 1 from pg_type where typname = 'membership_status') then
    create type public.membership_status as enum ('PENDING', 'APPROVED', 'REJECTED', 'REMOVED', 'LEFT');
  end if;
end
$$;

-- --------------------------------------------------- category catalogue

-- Categories are controlled data, not free text. A community row can only
-- reference a row of this table, so an invented category is rejected by the
-- database, not only by the API.
create table if not exists public.community_categories (
  slug text primary key,
  name text not null,
  sort_order integer not null default 0,
  constraint community_categories_slug_format check (slug ~ '^[a-z0-9-]{2,40}$'),
  constraint community_categories_name_length check (char_length(btrim(name)) between 2 and 80)
);

-- ------------------------------------------------------------- communities

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null,
  description text not null,
  country text not null,
  city text not null,
  category text not null references public.community_categories (slug) on delete restrict,
  visibility public.community_visibility not null default 'PUBLIC',
  join_policy public.community_join_policy not null default 'OPEN',
  -- Storage object paths, for example "<community-id>/avatar-1699999999999.webp".
  -- Never a public URL.
  avatar_path text,
  cover_path text,
  -- The creator. Nullable so a deleted account does not delete the community.
  created_by uuid references auth.users (id) on delete set null,
  -- Derived from approved memberships by a trigger. Never written by a client.
  member_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint communities_name_length check (char_length(btrim(name)) between 3 and 80),
  constraint communities_slug_format check (slug ~ '^[a-z0-9-]{2,80}$'),
  constraint communities_description_length
    check (char_length(btrim(description)) between 10 and 2000),
  constraint communities_country_length
    check (char_length(btrim(country)) between 2 and 60),
  constraint communities_city_length
    check (char_length(btrim(city)) between 2 and 80),
  constraint communities_member_count_positive check (member_count >= 0),
  constraint communities_avatar_path_shape
    check (avatar_path is null or avatar_path ~ ('^' || id::text || '/[A-Za-z0-9._-]+$')),
  constraint communities_cover_path_shape
    check (cover_path is null or cover_path ~ ('^' || id::text || '/[A-Za-z0-9._-]+$'))
);

-- One community per name, ignoring case. A second "Kenyans in Germany" is a
-- duplicate, not a different community.
create unique index if not exists communities_name_unique
  on public.communities (lower(name));

create unique index if not exists communities_slug_unique
  on public.communities (slug);

-- ------------------------------------------------------------ memberships

create table if not exists public.community_memberships (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.membership_role not null default 'MEMBER',
  status public.membership_status not null default 'PENDING',
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- One row per person per community. A second request updates this row.
  constraint community_memberships_unique unique (community_id, user_id),
  -- An approved membership always has a join date.
  constraint community_memberships_approved_shape
    check ((status = 'APPROVED' and joined_at is not null) or (status <> 'APPROVED'))
);

-- ---------------------------------------------------------------- indexes

create index if not exists communities_country_idx on public.communities (country);
create index if not exists communities_city_idx on public.communities (city);
create index if not exists communities_category_idx on public.communities (category);
create index if not exists communities_visibility_idx on public.communities (visibility);
create index if not exists communities_created_at_idx on public.communities (created_at desc);
create index if not exists communities_member_count_idx on public.communities (member_count desc);
create index if not exists communities_created_by_idx on public.communities (created_by);

create index if not exists community_memberships_community_idx
  on public.community_memberships (community_id, status);
create index if not exists community_memberships_user_idx
  on public.community_memberships (user_id, status);
create index if not exists community_memberships_role_idx
  on public.community_memberships (community_id, role)
  where status = 'APPROVED';
