# Phase 6 — Database architecture and migrations

## 1. Migration order

Apply in this order. Never skip a file. Each file is safe to run once.

| File | Contents |
| --- | --- |
| `0019_messaging_schema.sql` | `conversations`, `conversation_members`, `messages`, indexes |
| `0020_blocking.sql` | `blocks`, `hidden_pair()` replacement, `blocked_user_ids()`, block functions |
| `0021_account_restrictions_and_audit.sql` | `account_restrictions`, `audit_events`, restriction helpers |
| `0022_messaging_functions.sql` | conversation and message functions |
| `0023_reporting_schema.sql` | report and moderation enums and tables |
| `0024_moderation_functions.sql` | report submission and moderation workflow |
| `0025_phase6_rls.sql` | RLS, column grants, function privileges |
| `0026_connection_guards.sql` | suspension and block trigger on connection requests |
| `0027_moderation_target.sql` | authorised target lookup for moderators |
| `0028_role_based_access_control.sql` | RBAC layer (added after Phase 6; overrides `is_moderator`/`is_administrator` with permission checks) |

`0028` is part of the repository sequence. It keeps the Phase 6 policies valid
because it redefines `is_moderator()` and `is_administrator()` with
permission-based checks instead of role ranks. It uses the Phase 6
`account_restrictions` and `audit_events` tables.

## 2. Messaging tables

### conversations

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid pk | |
| `conversation_type` | enum `DIRECT` | one-to-one only |
| `status` | enum `ACTIVE`, `ARCHIVED` | |
| `pair_low`, `pair_high` | uuid | canonical order, check `pair_low < pair_high` |
| `created_by` | uuid | must be one of the pair |
| `created_at`, `updated_at`, `last_message_at` | timestamptz | |

`conversations_pair_key` is a unique index on `(pair_low, pair_high)`. Two
simultaneous creations cannot both succeed.

### conversation_members

Unique `(conversation_id, user_id)`. `last_read_at` is the read cursor.
`is_archived` is per member.

### messages

`content` is 1–4000 characters. A composite foreign key
`(conversation_id, sender_id) → conversation_members(conversation_id, user_id)`
means the database itself rejects a sender who is not a member. `deleted_at`
marks a soft delete. The row and the text stay.

## 3. Blocking

`blocks` has a unique `(blocker_id, blocked_id)` and a `blocker_id <> blocked_id`
check. `hidden_pair(a, b)` returns true when either side blocked the other. It is
`symmetric` and `security definer`, so the caller does not need to read the other
side's row.

`block_user()` closes existing relationships in the same transaction:
PENDING → CANCELLED, ACCEPTED → REMOVED. Old messages stay.

## 4. Account restrictions

`account_restrictions(user_id, kind, reason, created_by, expires_at, revoked_at)`.
`kind` is `MESSAGING` or `ACCOUNT`. An active row means the restriction applies.
`is_account_suspended()` and `is_messaging_restricted()` read it.

The table is separate from `profiles` because migration `0006` grants
`update` on the whole `profiles` table to authenticated users. A new column there
would be writable by its owner.

## 5. Reporting and moderation

- `reports`: validated polymorphic target (`target_type`, `target_id`), reason,
  status, assignment. A partial unique index allows one open report per reporter
  per target.
- `report_evidence`: one row per report. For a message report it copies the
  message id, conversation id, sender, content and timestamp at submission time.
- `report_status_events`: append-only status history.
- `moderation_actions`: one row per action, with reason, internal note, expiry
  and a link to the created restriction or removed message.
- `moderation_notes`: private notes, moderator-only.

## 6. Audit

`audit_events(actor_id, action, target_type, target_id, metadata, created_at)`.
Only `write_audit_event()` writes. No client role has execute on it.

## 7. RLS summary

| Table | Who can read | Who can write |
| --- | --- | --- |
| conversations | members | functions only |
| conversation_members | own row | functions only |
| messages | members | functions only |
| blocks | own blocker rows | functions only |
| reports | reporter, moderators | functions only |
| report_evidence | moderators | functions only |
| report_status_events | moderators | functions only |
| moderation_actions | moderators, target user (no internal note column) | functions only |
| moderation_notes | moderators | functions only |
| account_restrictions | own, moderators | functions only |
| audit_events | moderators / audit permission | service functions only |

## 8. Indexes

Conversation pair, last message time, member lookup, message keyset
`(conversation_id, created_at desc, id desc)`, block lookups, report status and
date, assignment, moderation action history, audit date and actor.

## 9. Execution instructions

1. Back up the database, or confirm that this is a development project.
2. Open the Supabase SQL editor, or `psql "$DATABASE_URL"`.
3. Run each file in the order in section 1.
4. Run `database/seeds/0003_event_categories.sql` if it is not applied yet.
5. Verify with these queries:

```sql
select to_regclass('public.messages'), to_regclass('public.blocks'),
       to_regclass('public.reports'), to_regclass('public.audit_events');

select proname from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('send_message', 'start_conversation', 'block_user',
                  'submit_report', 'moderation_add_action', 'hidden_pair')
order by proname;

select relname, relrowsecurity from pg_class
where relname in ('conversations', 'messages', 'blocks', 'reports',
                  'moderation_notes', 'audit_events');
```

Every table must show `relrowsecurity = true`.

6. Run `docs/PHASE_6/VERIFICATION/rls_phase6.sql` with real account ids.

These migrations have **not** been applied in this development environment. No
result in this document comes from a live run.
