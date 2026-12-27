-- 0001: Extensions and enum types used by the Phase 3 schema.
-- Safe to run more than once: every statement is guarded.

create extension if not exists "pgcrypto";

do $$
begin
  if not exists (select 1 from pg_type where typname = 'profile_visibility') then
    create type public.profile_visibility as enum ('PUBLIC', 'MEMBERS', 'PRIVATE');
  end if;
end
$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum (
      'VISITOR',
      'DIASPORA_MEMBER',
      'COMMUNITY_ORGANISER',
      'MODERATOR',
      'ADMINISTRATOR'
    );
  end if;
end
$$;
