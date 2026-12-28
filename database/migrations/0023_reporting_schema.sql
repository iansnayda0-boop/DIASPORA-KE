-- 0023: Reporting and moderation schema (Phase 6, Stage 6.2).
--
-- Reports use a validated polymorphic target: target_type plus target_id.
-- The submit function in 0024 checks that the target exists and that the
-- reporter is allowed to see it. reported_user_id carries the subject where
-- one exists (USER, PROFILE, MESSAGE, EVENT organiser).
--
-- Message evidence is copied into report_evidence at submission time. That
-- gives moderators the reported message only, not the whole conversation, and
-- it survives a later soft delete by the sender.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'report_reason') then
    create type public.report_reason as enum (
      'HARASSMENT',
      'SPAM',
      'IMPERSONATION',
      'INAPPROPRIATE_CONTENT',
      'SCAMS_OR_FRAUD',
      'HATE_OR_ABUSE',
      'THREATS_OR_INTIMIDATION',
      'OTHER'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'report_target_type') then
    create type public.report_target_type as enum ('USER', 'PROFILE', 'MESSAGE', 'COMMUNITY', 'EVENT');
  end if;
  if not exists (select 1 from pg_type where typname = 'report_status') then
    create type public.report_status as enum (
      'PENDING',
      'UNDER_REVIEW',
      'ACTION_TAKEN',
      'DISMISSED',
      'RESOLVED'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'moderation_action_type') then
    create type public.moderation_action_type as enum (
      'WARN_USER',
      'RESTRICT_MESSAGING',
      'SUSPEND_ACCOUNT',
      'REMOVE_CONTENT',
      'DISMISS_REPORT',
      'OTHER_APPROVED_ACTION'
    );
  end if;
end
$$;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_user_id uuid references auth.users (id) on delete set null,
  target_type public.report_target_type not null,
  target_id uuid not null,
  reason public.report_reason not null,
  description text,
  status public.report_status not null default 'PENDING',
  assigned_moderator_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,

  constraint reports_description_length
    check (description is null or char_length(description) <= 2000),
  constraint reports_other_needs_description
    check (reason <> 'OTHER' or (description is not null and char_length(btrim(description)) >= 10)),
  constraint reports_resolution_matches_status
    check (
      (status in ('ACTION_TAKEN', 'DISMISSED', 'RESOLVED') and resolved_at is not null)
      or (status in ('PENDING', 'UNDER_REVIEW') and resolved_at is null)
    )
);

-- One open report per reporter per target. Re-reporting after a decision is
-- allowed. The function also checks first, with a clear error message.
create unique index if not exists reports_one_open_per_reporter
  on public.reports (reporter_id, target_type, target_id)
  where status in ('PENDING', 'UNDER_REVIEW');

create index if not exists reports_status_idx on public.reports (status, created_at desc);
create index if not exists reports_created_idx on public.reports (created_at desc);
create index if not exists reports_assigned_idx on public.reports (assigned_moderator_id, status);
create index if not exists reports_reported_user_idx on public.reports (reported_user_id, created_at desc);
create index if not exists reports_reporter_idx on public.reports (reporter_id, created_at desc);

-- --------------------------------------------------------- report evidence

create table if not exists public.report_evidence (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  kind text not null default 'MESSAGE',
  message_id uuid,
  conversation_id uuid,
  message_sender_id uuid,
  content_snapshot text,
  message_created_at timestamptz,
  captured_at timestamptz not null default now(),

  constraint report_evidence_kind check (kind in ('MESSAGE')),
  constraint report_evidence_one_per_report unique (report_id)
);

-- ------------------------------------------------------ status history

create table if not exists public.report_status_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  from_status public.report_status,
  to_status public.report_status not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists report_status_events_report_idx
  on public.report_status_events (report_id, changed_at);

-- ------------------------------------------------------- moderation actions

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  moderator_id uuid not null references auth.users (id),
  target_user_id uuid references auth.users (id) on delete set null,
  action_type public.moderation_action_type not null,
  reason text not null,
  internal_note text,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  related_record_id uuid,

  constraint moderation_actions_reason_length
    check (char_length(btrim(reason)) between 3 and 1000),
  constraint moderation_actions_note_length
    check (internal_note is null or char_length(internal_note) <= 2000)
);

create index if not exists moderation_actions_report_idx
  on public.moderation_actions (report_id, created_at);
create index if not exists moderation_actions_target_idx
  on public.moderation_actions (target_user_id, created_at desc);
create index if not exists moderation_actions_created_idx
  on public.moderation_actions (created_at desc);

-- --------------------------------------------------------- moderation notes

create table if not exists public.moderation_notes (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  author_id uuid not null references auth.users (id),
  note text not null,
  created_at timestamptz not null default now(),

  constraint moderation_notes_length check (char_length(btrim(note)) between 1 and 2000)
);

create index if not exists moderation_notes_report_idx
  on public.moderation_notes (report_id, created_at);
