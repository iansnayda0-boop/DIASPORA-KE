-- 0021: Account restrictions and audit events (Phase 6, Stage 6.2).
--
-- Account status is NOT a column on profiles. Migration 0006 grants
-- "select, update on public.profiles to authenticated", so a new column there
-- would be writable by its owner. Restrictions therefore live in their own
-- table that the client cannot write.
--
-- A restriction is active when it is not revoked and (it never expires or it
-- expires in the future). A new restriction of the same kind replaces the
-- previous active one for that user.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'restriction_kind') then
    create type public.restriction_kind as enum ('MESSAGING', 'ACCOUNT');
  end if;
end
$$;

create table if not exists public.account_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.restriction_kind not null,
  reason text not null,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id),

  constraint account_restrictions_reason_length
    check (char_length(btrim(reason)) between 3 and 500),
  constraint account_restrictions_expiry_after_start
    check (expires_at is null or expires_at > created_at)
);

create index if not exists account_restrictions_user_idx
  on public.account_restrictions (user_id, kind, revoked_at, expires_at);

-- Latest active restriction of a kind, or null.
create or replace function public.active_restriction(p_user uuid, p_kind public.restriction_kind)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select r.id
  from public.account_restrictions r
  where r.user_id = p_user
    and r.kind = p_kind
    and r.revoked_at is null
    and (r.expires_at is null or r.expires_at > now())
  order by r.created_at desc
  limit 1;
$$;

create or replace function public.is_account_suspended(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.active_restriction(p_user, 'ACCOUNT') is not null;
$$;

create or replace function public.is_messaging_restricted(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_account_suspended(p_user)
      or public.active_restriction(p_user, 'MESSAGING') is not null;
$$;

-- --------------------------------------------------------------- audit events

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint audit_events_action_length check (char_length(action) between 2 and 60)
);

create index if not exists audit_events_created_idx on public.audit_events (created_at desc);
create index if not exists audit_events_actor_idx on public.audit_events (actor_id, created_at desc);
create index if not exists audit_events_target_idx on public.audit_events (target_type, target_id);

-- Internal writer. Only security definer functions call it.
create or replace function public.write_audit_event(
  p_actor uuid,
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_events (actor_id, action, target_type, target_id, metadata)
  values (p_actor, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb));
$$;
