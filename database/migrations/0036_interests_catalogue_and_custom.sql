-- 0036: Categorised interest catalogue, custom interests and a safe interests RPC.
--
-- Builds on migration 0004 (public.interests and public.user_interests).
-- Existing interest rows and user links are preserved. New columns:
--   category   - the group shown in the profile interests picker
--   is_custom  - true when a member created the interest themselves
--   created_by - the member who created a custom interest (null for presets)
--   sort_order - display order inside the catalogue
--
-- Direct table writes stay closed (0006 grants SELECT only). Members change
-- their own links through public.user_interests_set(), which is SECURITY
-- DEFINER, validates every input and takes auth.uid() from the session.

begin;

alter table public.interests
  add column if not exists category text not null default 'Additional interests',
  add column if not exists is_custom boolean not null default false,
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists sort_order integer not null default 0,
  add column if not exists updated_at timestamptz not null default now();

alter table public.interests
  drop constraint if exists interests_name_length;

alter table public.interests
  add constraint interests_name_length
  check (char_length(btrim(name)) between 2 and 60);

-- One name per interest, ignoring case and outer spaces. Custom entries also
-- reuse an existing interest with the same name instead of creating a copy.
drop index if exists public.interests_name_ci_unique;
create unique index if not exists interests_name_ci_unique
  on public.interests (lower(btrim(name)));

create index if not exists interests_catalogue_idx
  on public.interests (is_custom, sort_order, name);

-- ------------------------------------------------------------- catalogue data
-- Existing slugs are kept so old links and discovery filters continue to work.
-- Some rows are renamed to match the current catalogue.

insert into public.interests (slug, name, category, is_custom, created_by, sort_order)
values
  -- Technology and Innovation
  ('software-development', 'Software Development', 'Technology and Innovation', false, null, 10),
  ('artificial-intelligence', 'Artificial Intelligence', 'Technology and Innovation', false, null, 20),
  ('cybersecurity', 'Cybersecurity', 'Technology and Innovation', false, null, 30),
  ('data-science', 'Data Science', 'Technology and Innovation', false, null, 40),
  ('networking', 'Networking', 'Technology and Innovation', false, null, 50),
  ('cloud-computing', 'Cloud Computing', 'Technology and Innovation', false, null, 60),
  ('robotics', 'Robotics', 'Technology and Innovation', false, null, 70),
  ('information-technology', 'Information Technology', 'Technology and Innovation', false, null, 80),
  ('digital-innovation', 'Digital Innovation', 'Technology and Innovation', false, null, 90),
  ('technology', 'Technology', 'Technology and Innovation', false, null, 100),

  -- Business and Entrepreneurship
  ('entrepreneurship', 'Entrepreneurship', 'Business and Entrepreneurship', false, null, 110),
  ('startups', 'Startups', 'Business and Entrepreneurship', false, null, 120),
  ('investment', 'Investment', 'Business and Entrepreneurship', false, null, 130),
  ('finance', 'Finance', 'Business and Entrepreneurship', false, null, 140),
  ('marketing', 'Marketing', 'Business and Entrepreneurship', false, null, 150),
  ('e-commerce', 'E-Commerce', 'Business and Entrepreneurship', false, null, 160),
  ('real-estate', 'Real Estate', 'Business and Entrepreneurship', false, null, 170),
  ('business-development', 'Business Development', 'Business and Entrepreneurship', false, null, 180),
  ('business', 'Business and Entrepreneurship', 'Business and Entrepreneurship', false, null, 190),

  -- Education and Knowledge
  ('academic-research', 'Academic Research', 'Education and Knowledge', false, null, 200),
  ('reading', 'Reading', 'Education and Knowledge', false, null, 210),
  ('writing', 'Writing', 'Education and Knowledge', false, null, 220),
  ('online-learning', 'Online Learning', 'Education and Knowledge', false, null, 230),
  ('personal-development', 'Personal Development', 'Education and Knowledge', false, null, 240),
  ('science', 'Science', 'Education and Knowledge', false, null, 250),
  ('technology-education', 'Technology Education', 'Education and Knowledge', false, null, 260),
  ('education', 'Education and Study', 'Education and Knowledge', false, null, 270),

  -- Arts and Creativity
  ('photography', 'Photography', 'Arts and Creativity', false, null, 300),
  ('videography', 'Videography', 'Arts and Creativity', false, null, 310),
  ('music', 'Music', 'Arts and Creativity', false, null, 320),
  ('drawing', 'Drawing', 'Arts and Creativity', false, null, 330),
  ('graphic-design', 'Graphic Design', 'Arts and Creativity', false, null, 340),
  ('fashion', 'Fashion', 'Arts and Creativity', false, null, 350),
  ('film', 'Film', 'Arts and Creativity', false, null, 360),
  ('content-creation', 'Content Creation', 'Arts and Creativity', false, null, 370),
  ('arts', 'Arts and Film', 'Arts and Creativity', false, null, 380),

  -- Sports and Fitness
  ('football', 'Football', 'Sports and Fitness', false, null, 400),
  ('basketball', 'Basketball', 'Sports and Fitness', false, null, 410),
  ('athletics', 'Athletics', 'Sports and Fitness', false, null, 420),
  ('swimming', 'Swimming', 'Sports and Fitness', false, null, 430),
  ('gym-and-fitness', 'Gym and Fitness', 'Sports and Fitness', false, null, 440),
  ('cycling', 'Cycling', 'Sports and Fitness', false, null, 450),
  ('hiking', 'Hiking', 'Sports and Fitness', false, null, 460),
  ('martial-arts', 'Martial Arts', 'Sports and Fitness', false, null, 470),
  ('sports', 'Sports and Fitness', 'Sports and Fitness', false, null, 480),

  -- Lifestyle and Social Interests
  ('travelling', 'Travelling', 'Lifestyle and Social Interests', false, null, 500),
  ('food', 'Cooking', 'Lifestyle and Social Interests', false, null, 510),
  ('culture-general', 'Culture', 'Lifestyle and Social Interests', false, null, 520),
  ('volunteering', 'Volunteering', 'Lifestyle and Social Interests', false, null, 530),
  ('community-development', 'Community Development', 'Lifestyle and Social Interests', false, null, 540),
  ('social-activities', 'Social Activities', 'Lifestyle and Social Interests', false, null, 550),
  ('language-learning', 'Language Learning', 'Lifestyle and Social Interests', false, null, 560),
  ('culture', 'Kenyan Culture', 'Lifestyle and Social Interests', false, null, 570),
  ('community', 'Community and Volunteering', 'Lifestyle and Social Interests', false, null, 580),
  ('family', 'Family and Parenting', 'Lifestyle and Social Interests', false, null, 590),
  ('travel', 'Travel and Road Trips', 'Lifestyle and Social Interests', false, null, 600),

  -- Additional interests
  ('agriculture', 'Agriculture', 'Additional interests', false, null, 700),
  ('environmental-conservation', 'Environmental Conservation', 'Additional interests', false, null, 710),
  ('politics-and-governance', 'Politics and Governance', 'Additional interests', false, null, 720),
  ('history', 'History', 'Additional interests', false, null, 730),
  ('faith', 'Religion and Spirituality', 'Additional interests', false, null, 740),
  ('health', 'Health and Wellness', 'Additional interests', false, null, 750),
  ('gaming', 'Gaming', 'Additional interests', false, null, 760),
  ('automotive', 'Automotive', 'Additional interests', false, null, 770),
  ('aviation', 'Aviation', 'Additional interests', false, null, 780),
  ('career', 'Career and Jobs', 'Additional interests', false, null, 790),
  ('law', 'Immigration and Legal Support', 'Additional interests', false, null, 800)
on conflict (slug) do update
set name = excluded.name,
    category = excluded.category,
    is_custom = false,
    created_by = null,
    sort_order = excluded.sort_order,
    updated_at = now();

-- ------------------------------------------------------- member interests RPC

drop function if exists public.user_interests_set(uuid[], text[]);

create function public.user_interests_set(
  p_interest_ids uuid[] default '{}',
  p_custom_interests text[] default '{}'
)
returns table (
  id uuid,
  slug text,
  name text,
  category text,
  is_custom boolean
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[] := coalesce(p_interest_ids, '{}');
  v_custom text[] := coalesce(p_custom_interests, '{}');
  v_name text;
  v_slug text;
  v_existing uuid;
  v_index integer;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.rbac_has_permission(v_uid, 'member.profile') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if coalesce(array_length(v_custom, 1), 0) > 10 then
    raise exception using errcode = '22023', message = 'TOO_MANY_CUSTOM_INTERESTS';
  end if;

  -- Remove duplicates and nulls from the id list.
  select coalesce(array_agg(distinct x), '{}')
    into v_ids
  from unnest(v_ids) as x
  where x is not null;

  if exists (
    select 1
    from unnest(v_ids) as x
    where not exists (select 1 from public.interests i where i.id = x)
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_INTEREST';
  end if;

  -- Resolve or create each custom interest. Case-insensitive name matching
  -- reuses an existing row, so two members never create duplicate records.
  for v_index in 1 .. coalesce(array_length(v_custom, 1), 0) loop
    v_name := regexp_replace(btrim(coalesce(v_custom[v_index], '')), '\s+', ' ', 'g');
    if char_length(v_name) < 2 or char_length(v_name) > 40 then
      raise exception using errcode = '22023', message = 'INVALID_CUSTOM_INTEREST';
    end if;
    if v_name ~ '[<>]'
       or v_name ~ '[[:cntrl:]]'
       or position('--' in v_name) > 0
       or position(';' in v_name) > 0 then
      raise exception using errcode = '22023', message = 'INVALID_CUSTOM_INTEREST';
    end if;

    select i.id into v_existing
    from public.interests i
    where lower(btrim(i.name)) = lower(v_name)
    limit 1;

    if v_existing is null then
      v_slug := 'custom-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 18);
      insert into public.interests (slug, name, category, is_custom, created_by, sort_order)
      values (v_slug, v_name, 'Custom interests', true, v_uid, 9999)
      returning public.interests.id into v_existing;
    end if;

    if not (v_existing = any(v_ids)) then
      v_ids := array_append(v_ids, v_existing);
    end if;
  end loop;

  if (select count(*) from public.interests i where i.id = any(v_ids) and i.is_custom) > 10 then
    raise exception using errcode = '22023', message = 'TOO_MANY_CUSTOM_INTERESTS';
  end if;

  if coalesce(array_length(v_ids, 1), 0) > 50 then
    raise exception using errcode = '22023', message = 'TOO_MANY_INTERESTS';
  end if;

  -- Replace this member's links in one transaction. Ownership comes from the
  -- session, never from a request parameter.
  delete from public.user_interests ui
  where ui.user_id = v_uid
    and not (ui.interest_id = any(v_ids));

  if coalesce(array_length(v_ids, 1), 0) > 0 then
    insert into public.user_interests (user_id, interest_id)
    select v_uid, x
    from unnest(v_ids) as x
    on conflict (user_id, interest_id) do nothing;
  end if;

  return query
  select i.id, i.slug, i.name, i.category, i.is_custom
  from public.user_interests ui
  join public.interests i on i.id = ui.interest_id
  where ui.user_id = v_uid
  order by i.sort_order, i.name;
end;
$$;

revoke all on function public.user_interests_set(uuid[], text[]) from public, anon;
grant execute on function public.user_interests_set(uuid[], text[]) to authenticated;

commit;
