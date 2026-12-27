-- 0005: Profile creation trigger and timestamp maintenance.
--
-- Strategy: a PostgreSQL trigger on auth.users. Supabase Auth owns identity, so
-- the profile row is created in the same transaction as the auth user. If the
-- profile insert fails, the whole sign-up fails: no half-created accounts.
-- The backend can still repair a missing profile (idempotent upsert) from
-- GET /api/profiles/me, which is the recovery path.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- The client sends these values at sign-up. A value outside the range of the
  -- profile checks must never make the whole sign-up fail, so each one is
  -- dropped when it is too short or too long. The member can edit it later.
  v_full_name text := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_country text := btrim(coalesce(new.raw_user_meta_data ->> 'country_of_residence', ''));
  v_city text := btrim(coalesce(new.raw_user_meta_data ->> 'city_of_residence', ''));
begin
  insert into public.profiles (user_id, full_name, country_of_residence, city_of_residence)
  values (
    new.id,
    case when char_length(v_full_name) between 2 and 100 then v_full_name end,
    case when char_length(v_country) between 2 and 60 then v_country end,
    case when char_length(v_city) between 2 and 80 then v_city end
  )
  on conflict (user_id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'DIASPORA_MEMBER')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- The function must not be callable from the client API.
revoke all on function public.handle_new_user() from public, anon, authenticated;
