-- 0030: Phase 7 notification schema.
--
-- Adds in-app notifications, per-user notification preferences and an email
-- outbox. Nothing here replaces an earlier table. Every statement is guarded so
-- the migration can be re-run.
--
-- Security model:
--   * notifications: an authenticated user may read their own rows and update
--     only read_at / deleted_at on their own rows. No insert or hard-delete
--     grant exists for clients. The backend inserts with the service-role key.
--   * notification_preferences: each user reads and writes only their own row.
--   * notification_email_outbox: no client access at all (service role only).
--
-- Outbox status meaning:
--   PENDING / PROCESSING  waiting for or inside a dispatch attempt
--   SENT                  accepted by the email provider (provider message id
--                         stored); provider-confirmed delivery is not tracked
--   FAILED                permanent error or retry limit reached
-- A row is retry-eligible while status = 'PENDING' and next_attempt_at <= now()
-- and attempts < max_attempts.

-- ------------------------------------------------------------------ enums

do $$
begin
  if not exists (select 1 from pg_type where typname = 'notification_category') then
    create type public.notification_category as enum (
      'CONNECTIONS', 'COMMUNITIES', 'EVENTS', 'MESSAGING',
      'MODERATION', 'ACCOUNT', 'SYSTEM'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'email_delivery_status') then
    create type public.email_delivery_status as enum (
      'PENDING', 'PROCESSING', 'SENT', 'FAILED'
    );
  end if;
end
$$;

-- ------------------------------------------------------------ notifications

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  -- Recipient. Always a verified user id supplied by server-side code.
  user_id uuid not null references auth.users (id) on delete cascade,
  category public.notification_category not null,
  type text not null,
  title text not null,
  body text not null default '',
  -- Safe, app-relative destination. Never an external URL.
  link_path text,
  read_at timestamptz,
  -- Soft delete: the user removes the row from their own list only. The
  -- underlying event, message, membership or community is never touched.
  deleted_at timestamptz,
  related_entity_type text,
  related_entity_id uuid,
  -- Per-recipient idempotency key. Null means "no deduplication".
  dedupe_key text,
  created_at timestamptz not null default now(),

  constraint notifications_type_format check (type ~ '^[A-Z][A-Z0-9_]{2,49}$'),
  constraint notifications_title_length check (char_length(btrim(title)) between 1 and 160),
  constraint notifications_body_length check (char_length(body) <= 600),
  constraint notifications_link_safe
    check (
      link_path is null
      or (link_path ~ '^/[A-Za-z0-9/_?=&.%-]*$' and link_path not like '//%')
    ),
  constraint notifications_dedupe_length
    check (dedupe_key is null or char_length(dedupe_key) between 3 and 200)
);

-- One logical event per recipient. NULL dedupe_key rows are not limited.
create unique index if not exists notifications_user_dedupe_key
  on public.notifications (user_id, dedupe_key);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc)
  where deleted_at is null;

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null and deleted_at is null;

create index if not exists notifications_user_category_idx
  on public.notifications (user_id, category, created_at desc)
  where deleted_at is null;

-- ------------------------------------------------- notification preferences

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default true,
  connections boolean not null default true,
  communities boolean not null default true,
  events boolean not null default true,
  messages boolean not null default true,
  moderation boolean not null default true,
  system boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ACCOUNT notifications have no preference column: they are always delivered
-- because they carry account-security information.

-- ------------------------------------------------------ email delivery outbox

create table if not exists public.notification_email_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  notification_id uuid references public.notifications (id) on delete set null,
  category public.notification_category not null,
  notification_type text not null,
  dedupe_key text,
  subject text not null,
  body text not null,
  link_path text,
  status public.email_delivery_status not null default 'PENDING',
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  provider_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint notification_email_outbox_attempts_range
    check (attempts >= 0 and max_attempts between 1 and 10),
  constraint notification_email_outbox_subject_length
    check (char_length(btrim(subject)) between 1 and 200),
  constraint notification_email_outbox_body_length
    check (char_length(body) between 1 and 2000),
  constraint notification_email_outbox_error_length
    check (last_error is null or char_length(last_error) <= 500),
  constraint notification_email_outbox_link_safe
    check (
      link_path is null
      or (link_path ~ '^/[A-Za-z0-9/_?=&.%-]*$' and link_path not like '//%')
    ),
  constraint notification_email_outbox_sent_shape
    check ((status = 'SENT') = (sent_at is not null))
);

-- One email row per notification.
create unique index if not exists notification_email_outbox_notification_key
  on public.notification_email_outbox (notification_id);

-- One email per logical event (NULL keys are not limited).
create unique index if not exists notification_email_outbox_dedupe_key
  on public.notification_email_outbox (dedupe_key);

create index if not exists notification_email_outbox_queue_idx
  on public.notification_email_outbox (status, next_attempt_at, created_at);

create index if not exists notification_email_outbox_user_idx
  on public.notification_email_outbox (user_id, created_at desc);

-- --------------------------------------------------------- RLS and privileges

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_email_outbox enable row level security;

revoke all on public.notifications from anon, authenticated;
revoke all on public.notification_preferences from anon, authenticated;
revoke all on public.notification_email_outbox from anon, authenticated;

-- Users read their own notifications and may only change read_at / deleted_at.
-- Column-level grants make every other column immutable from the client key.
grant select on public.notifications to authenticated;
grant update (read_at, deleted_at) on public.notifications to authenticated;

grant select, insert, update on public.notification_preferences to authenticated;

drop policy if exists "notifications: read own" on public.notifications;
create policy "notifications: read own"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications: update own" on public.notifications;
create policy "notifications: update own"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- No insert and no delete policy: clients cannot create notifications for
-- themselves or for another user. The backend uses the service-role key.

drop policy if exists "notification preferences: read own" on public.notification_preferences;
create policy "notification preferences: read own"
  on public.notification_preferences for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "notification preferences: insert own" on public.notification_preferences;
create policy "notification preferences: insert own"
  on public.notification_preferences for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "notification preferences: update own" on public.notification_preferences;
create policy "notification preferences: update own"
  on public.notification_preferences for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- notification_email_outbox has RLS enabled and no policies or grants. Only the
-- service-role key (server side) can read or write it.

-- --------------------------------------------------------------- verification

-- Run after applying:
--   select tablename, rowsecurity from pg_tables
--    where schemaname = 'public'
--      and tablename in ('notifications','notification_preferences','notification_email_outbox');
--   select column_name, privilege_type from information_schema.column_privileges
--    where table_name = 'notifications' and grantee = 'authenticated'
--    order by privilege_type, column_name;
--   select indexname from pg_indexes
--    where tablename in ('notifications','notification_email_outbox');
