-- 0042: Restore the profile fields and discovery functions expected by the
-- application. This migration is additive and preserves existing profile data.

alter table public.profiles
  add column if not exists languages text[] not null default '{}',
  add column if not exists skills text[] not null default '{}',
  add column if not exists show_country boolean not null default true,
  add column if not exists show_city boolean not null default true,
  add column if not exists show_interests boolean not null default true,
  add column if not exists show_professional_info boolean not null default true,
  add column if not exists show_activity_status boolean not null default true,
  add column if not exists allow_connection_requests boolean not null default true,
  add column if not exists allow_direct_messages boolean not null default true,
  add column if not exists location_discovery boolean not null default false,
  add column if not exists last_active_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_languages_limit'
  ) then
    alter table public.profiles
      add constraint profiles_languages_limit check (cardinality(languages) <= 10);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_skills_limit'
  ) then
    alter table public.profiles
      add constraint profiles_skills_limit check (cardinality(skills) <= 20);
  end if;
end
$$;

create index if not exists profiles_last_active_idx
  on public.profiles (last_active_at desc nulls last)
  where discoverable and profile_visibility <> 'PRIVATE';

create index if not exists profiles_location_discovery_idx
  on public.profiles (country_of_residence, city_of_residence)
  where discoverable and profile_visibility <> 'PRIVATE' and location_discovery;

create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  insert into public.profiles (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;

  select * into v_profile
  from public.profiles p
  where p.user_id = v_uid;
  return v_profile;
end;
$$;

revoke all on function public.ensure_my_profile() from public, anon;
grant execute on function public.ensure_my_profile() to authenticated;

create or replace function public.touch_my_activity()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.profiles
  set last_active_at = now()
  where user_id = auth.uid();
$$;

revoke all on function public.touch_my_activity() from public, anon;
grant execute on function public.touch_my_activity() to authenticated;

create or replace function public.verified_member_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct ur.user_id), '{}'::uuid[])
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  where r.slug = 'verified_member'
    and ur.is_active
    and (ur.expires_at is null or ur.expires_at > now())
    and r.is_active;
$$;

revoke all on function public.verified_member_ids() from public, anon;
grant execute on function public.verified_member_ids() to authenticated;

create or replace function public.discovery_profile_ids(p_term text)
returns uuid[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_term text := btrim(coalesce(p_term, ''));
  v_ids uuid[];
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if v_term = '' then
    return '{}'::uuid[];
  end if;

  select coalesce(array_agg(p.user_id), '{}'::uuid[])
  into v_ids
  from (
    select p.user_id
    from public.profiles p
    where p.user_id <> auth.uid()
      and p.discoverable
      and p.profile_visibility <> 'PRIVATE'
      and not public.hidden_pair(auth.uid(), p.user_id)
      and (
        p.full_name ilike '%' || v_term || '%'
        or p.username ilike '%' || v_term || '%'
        or p.occupation ilike '%' || v_term || '%'
        or p.bio ilike '%' || v_term || '%'
        or p.city_of_residence ilike '%' || v_term || '%'
        or p.country_of_residence ilike '%' || v_term || '%'
        or array_to_string(p.skills, ' ') ilike '%' || v_term || '%'
        or array_to_string(p.languages, ' ') ilike '%' || v_term || '%'
      )
    order by p.user_id
    limit 1000
  ) p;
  return v_ids;
end;
$$;

revoke all on function public.discovery_profile_ids(text) from public, anon;
grant execute on function public.discovery_profile_ids(text) to authenticated;

create or replace function public.discovery_profile_ids_by_languages(p_languages text[])
returns uuid[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_languages is null or cardinality(p_languages) = 0 then
    return '{}'::uuid[];
  end if;

  select coalesce(array_agg(p.user_id), '{}'::uuid[])
  into v_ids
  from (
    select pr.user_id
    from public.profiles pr
    where pr.user_id <> v_uid
      and pr.discoverable
      and pr.profile_visibility <> 'PRIVATE'
      and not public.hidden_pair(v_uid, pr.user_id)
      and exists (
        select 1
        from unnest(pr.languages) pl
        join unnest(p_languages) ql
          on lower(btrim(pl)) = lower(btrim(ql))
      )
    order by pr.user_id
    limit 1000
  ) p;
  return v_ids;
end;
$$;

revoke all on function public.discovery_profile_ids_by_languages(text[]) from public, anon;
grant execute on function public.discovery_profile_ids_by_languages(text[]) to authenticated;

create or replace function public.list_profile_languages()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    array_agg(distinct btrim(l) order by btrim(l)),
    '{}'::text[]
  )
  from public.profiles p
  cross join lateral unnest(p.languages) l
  where auth.uid() is not null
    and p.discoverable
    and p.profile_visibility <> 'PRIVATE'
    and btrim(l) <> '';
$$;

revoke all on function public.list_profile_languages() from public, anon;
grant execute on function public.list_profile_languages() to authenticated;
