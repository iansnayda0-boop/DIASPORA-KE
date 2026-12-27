-- 0004: Interests and the user_interests link table.
--
-- Interests are a lookup list, not a free-text array on the profile. Phase 4
-- discovery can then match members by interest without parsing strings.

create table if not exists public.interests (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now(),
  constraint interests_slug_format check (slug ~ '^[a-z0-9-]{2,40}$')
);

create table if not exists public.user_interests (
  user_id uuid not null references auth.users (id) on delete cascade,
  interest_id uuid not null references public.interests (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, interest_id)
);

create index if not exists user_interests_interest_idx on public.user_interests (interest_id);
