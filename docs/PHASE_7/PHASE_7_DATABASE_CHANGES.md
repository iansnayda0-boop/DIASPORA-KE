# Phase 7 — Database changes

## 1. Migration file

`database/migrations/0030_phase7_notifications.sql`

Status: **applied and verified** on the hosted Diaspora KE Supabase project.
Migration `0030_phase7_notifications` was recorded as version
`20261228203847`. Follow-up migration
`0033_phase7_notification_rls_initplan` was recorded as version
`20261228204130` to preserve the same ownership checks while evaluating
`auth.uid()` once per statement.

The migration is guarded against duplicate objects (`if not exists`, `drop
policy if exists`). It does not touch or drop any existing table or row from
migrations `0001`–`0029`. If `0030` is rerun after `0033`, rerun `0033` afterward
to restore the optimized policy expressions.

## 2. What the migration adds

### Enums

- `notification_category`: `CONNECTIONS`, `COMMUNITIES`, `EVENTS`, `MESSAGING`,
  `MODERATION`, `ACCOUNT`, `SYSTEM`.
- `email_delivery_status`: `PENDING`, `PROCESSING`, `SENT`, `FAILED`.

### `public.notifications`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | default `gen_random_uuid()` |
| `user_id` | uuid | recipient, FK `auth.users`, cascade delete |
| `category` | `notification_category` | |
| `type` | text | format `^[A-Z][A-Z0-9_]{2,49}$` |
| `title` | text | 1–160 characters after trim |
| `body` | text | up to 600 characters |
| `link_path` | text nullable | app-relative only, no `//` |
| `read_at` | timestamptz nullable | null = unread |
| `deleted_at` | timestamptz nullable | soft delete; hidden from lists and counts |
| `related_entity_type` | text nullable | |
| `related_entity_id` | uuid nullable | |
| `dedupe_key` | text nullable | unique per recipient |
| `created_at` | timestamptz | default `now()` |

Indexes: unique `(user_id, dedupe_key)`, `(user_id, created_at desc)` where not
deleted, unread partial index `(user_id, created_at desc) where read_at is null
and deleted_at is null`, `(user_id, category, created_at desc)` where not
deleted.

### `public.notification_preferences`

One row per user (`user_id` PK, FK `auth.users`, cascade delete). Boolean
columns: `in_app_enabled`, `email_enabled`, `connections`, `communities`,
`events`, `messages`, `moderation`, `system`, all default `true`. Plus
`created_at`, `updated_at`.

`ACCOUNT` notifications have no column and are always delivered.

### `public.notification_email_outbox`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid | recipient, FK `auth.users` |
| `notification_id` | uuid nullable | FK `notifications`, unique, `on delete set null` |
| `category`, `notification_type` | | snapshot of the event |
| `dedupe_key` | text nullable | unique, includes recipient |
| `subject`, `body`, `link_path` | text | snapshot used for delivery |
| `status` | `email_delivery_status` | default `PENDING` |
| `attempts`, `max_attempts` | integer | defaults 0 and 3 (1–10) |
| `next_attempt_at`, `locked_at`, `sent_at` | timestamptz | retry / claim / sent |
| `provider_message_id` | text nullable | Resend message id |
| `last_error` | text nullable | safe code and message, max 500 |
| `created_at`, `updated_at` | timestamptz | |

Indexes: unique `notification_id`, unique `dedupe_key`, queue index
`(status, next_attempt_at, created_at)`, `(user_id, created_at desc)`.

## 3. Row-Level Security and privileges

| Table | RLS | Grants to `authenticated` | Policies |
| --- | --- | --- | --- |
| `notifications` | enabled | `select`; `update (read_at, deleted_at)` only | read own; update own (`user_id = (select auth.uid())`). No insert, no hard delete. |
| `notification_preferences` | enabled | `select, insert, update` | read own; insert own; update own |
| `notification_email_outbox` | enabled | none | none (service role only) |

`anon` has no privileges on any of the three tables.

Effect:

- A user cannot read or change another user's notifications or preferences.
- A user cannot forge a notification (no insert grant) or alter its text,
  category, recipient or dedupe key (column-level update grant).
- Deleting a notification is a soft delete (`deleted_at`); the underlying
  event, message, post or membership is never touched.
- No client can read or change email delivery records.

## 4. Deployment and verification

The hosted project was missing the notification tables because migration `0030`
had not been applied. The existing additive migration was applied without
changing or deleting existing application data. The hosted database currently
records migrations `0030` and `0033`; community migrations `0031` and `0032`
were not applied as part of this notification fix.

For another environment, apply the numbered migration files in order. The
notification follow-up `0033` depends on `0030` and optimizes its policies.
Then run the verification queries below.

The verified client privileges are:

- `anon` cannot read notifications.
- `authenticated` can read only RLS-filtered notifications and can update only
  `read_at` and `deleted_at`.
- `authenticated` cannot change notification content or read the email outbox.
- Notification preference access is limited to the caller's own row by RLS.

Realtime publication membership is not enabled. The unread badge uses the
existing 60-second polling fallback; the notification list refreshes on its
existing actions or when reopened/reloaded. No Realtime behavior is claimed.

For a complete two-user behavioral check, run the two-user RLS check in
   `docs/PHASE_7/VERIFICATION/phase7_rls_verify.sql` (as separate signed-in
   users, not the service role). Record the result in
   `docs/PHASE_7/PHASE_7_TEST_REPORT.md`.

## 5. Verification queries

```sql
-- 1. Tables and RLS enabled
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('notifications', 'notification_preferences', 'notification_email_outbox');

-- 2. Enum types
select typname, array_agg(enumlabel order by enumsortorder) as labels
from pg_type t join pg_enum e on e.enumtypid = t.oid
where typname in ('notification_category', 'email_delivery_status')
group by typname;

-- 3. Client column grants (expect select plus update on read_at, deleted_at only)
select privilege_type, column_name
from information_schema.column_privileges
where table_schema = 'public'
  and table_name = 'notifications'
  and grantee = 'authenticated'
order by privilege_type, column_name;

-- 4. Indexes
select tablename, indexname from pg_indexes
where schemaname = 'public'
  and tablename in ('notifications', 'notification_preferences', 'notification_email_outbox')
order by tablename, indexname;

-- 5. Policies
select tablename, policyname, cmd from pg_policies
where schemaname = 'public'
  and tablename in ('notifications', 'notification_preferences', 'notification_email_outbox')
order by tablename, policyname;
```

## 6. Rollback

Only if the feature must be removed and no data must be kept:

```sql
drop table if exists public.notification_email_outbox;
drop table if exists public.notification_preferences;
drop table if exists public.notifications;
drop type if exists public.email_delivery_status;
drop type if exists public.notification_category;
```

This destroys notification data. Do not run it on production data without
explicit approval.
