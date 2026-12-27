-- 0002: Profile table.
-- One profile per Supabase Auth user. The user_id column is the only link to
-- auth.users, and it is unique, so duplicate profiles are impossible.

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  full_name text,
  username text,
  country_of_residence text,
  city_of_residence text,
  bio text,
  occupation text,
  -- Storage object path inside the private profile-avatars bucket, for example
  -- "<user-id>/avatar-1699999999999.webp". Never a public URL.
  avatar_path text,
  profile_visibility public.profile_visibility not null default 'MEMBERS',
  discoverable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_full_name_length
    check (full_name is null or char_length(btrim(full_name)) between 2 and 100),
  constraint profiles_username_format
    check (username is null or username ~ '^[a-z0-9_]{3,30}$'),
  constraint profiles_country_length
    check (country_of_residence is null or char_length(btrim(country_of_residence)) between 2 and 60),
  constraint profiles_city_length
    check (city_of_residence is null or char_length(btrim(city_of_residence)) between 2 and 80),
  constraint profiles_bio_length
    check (bio is null or char_length(bio) <= 500),
  constraint profiles_occupation_length
    check (occupation is null or char_length(occupation) <= 100),
  constraint profiles_avatar_path_shape
    check (avatar_path is null or avatar_path ~ ('^' || user_id::text || '/[A-Za-z0-9._-]+$'))
);

-- Usernames are stored lower case, so a plain unique index is enough.
create unique index if not exists profiles_username_key
  on public.profiles (username)
  where username is not null;

-- Discovery reads filter on location and visibility. This partial index keeps
-- private or hidden profiles out of the index, and makes the common query fast.
create index if not exists profiles_discovery_idx
  on public.profiles (country_of_residence, city_of_residence)
  where discoverable and profile_visibility <> 'PRIVATE';

create index if not exists profiles_user_id_idx on public.profiles (user_id);
