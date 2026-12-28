-- 0024: Report submission, moderation workflow and audit (Phase 6, Stages 6.7
-- and 6.8).
--
-- Role source is public.user_roles, the only role table. Every privileged
-- function re-checks the role itself, so a direct RPC call cannot skip the
-- Express middleware.
--
-- Conflict of interest: a moderator cannot review a report they filed.

create or replace function public.is_moderator(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = p_user and r.role in ('MODERATOR', 'ADMINISTRATOR')
  );
$$;

create or replace function public.is_administrator(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = p_user and r.role = 'ADMINISTRATOR'
  );
$$;

-- ------------------------------------------------------------ submit_report

create or replace function public.submit_report(
  p_target_type public.report_target_type,
  p_target_id uuid,
  p_reason public.report_reason,
  p_description text default null
)
returns public.reports
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report public.reports;
  v_reported_user uuid;
  v_message public.messages;
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if public.is_account_suspended(v_uid) then
    raise exception using errcode = '42501', message = 'ACCOUNT_SUSPENDED';
  end if;
  if p_target_id is null then
    raise exception using errcode = 'P0001', message = 'INVALID_TARGET';
  end if;
  if v_description is not null and char_length(v_description) > 2000 then
    raise exception using errcode = 'P0001', message = 'DESCRIPTION_TOO_LONG';
  end if;
  if p_reason = 'OTHER' and (v_description is null or char_length(v_description) < 10) then
    raise exception using errcode = 'P0001', message = 'OTHER_REASON_NEEDS_DESCRIPTION';
  end if;

  if p_target_type in ('USER', 'PROFILE') then
    if p_target_id = v_uid then
      raise exception using errcode = 'P0001', message = 'CANNOT_REPORT_SELF';
    end if;
    if not exists (select 1 from public.profiles p where p.user_id = p_target_id) then
      raise exception using errcode = 'P0001', message = 'TARGET_NOT_FOUND';
    end if;
    v_reported_user := p_target_id;

  elsif p_target_type = 'MESSAGE' then
    select * into v_message from public.messages m where m.id = p_target_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'TARGET_NOT_FOUND';
    end if;
    if not exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = v_message.conversation_id and cm.user_id = v_uid
    ) then
      raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
    end if;
    if v_message.sender_id = v_uid then
      raise exception using errcode = 'P0001', message = 'CANNOT_REPORT_OWN_MESSAGE';
    end if;
    v_reported_user := v_message.sender_id;

  elsif p_target_type = 'COMMUNITY' then
    if not exists (select 1 from public.communities c where c.id = p_target_id) then
      raise exception using errcode = 'P0001', message = 'TARGET_NOT_FOUND';
    end if;

  elsif p_target_type = 'EVENT' then
    select e.organizer_id into v_reported_user
    from public.events e where e.id = p_target_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'TARGET_NOT_FOUND';
    end if;
    if v_reported_user = v_uid then
      raise exception using errcode = 'P0001', message = 'CANNOT_REPORT_SELF';
    end if;
  end if;

  if exists (
    select 1 from public.reports r
    where r.reporter_id = v_uid
      and r.target_type = p_target_type
      and r.target_id = p_target_id
      and r.status in ('PENDING', 'UNDER_REVIEW')
  ) then
    raise exception using errcode = 'P0001', message = 'ALREADY_REPORTED';
  end if;

  insert into public.reports (reporter_id, reported_user_id, target_type, target_id, reason, description)
  values (v_uid, v_reported_user, p_target_type, p_target_id, p_reason, v_description)
  returning * into v_report;

  if p_target_type = 'MESSAGE' then
    insert into public.report_evidence (
      report_id, kind, message_id, conversation_id, message_sender_id,
      content_snapshot, message_created_at
    )
    values (
      v_report.id, 'MESSAGE', v_message.id, v_message.conversation_id,
      v_message.sender_id, v_message.content, v_message.created_at
    );
  end if;

  insert into public.report_status_events (report_id, from_status, to_status, changed_by)
  values (v_report.id, null, 'PENDING', v_uid);

  perform public.write_audit_event(
    v_uid,
    'REPORT_SUBMITTED',
    p_target_type::text,
    p_target_id::text,
    jsonb_build_object('report_id', v_report.id, 'reason', p_reason)
  );

  return v_report;
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'ALREADY_REPORTED';
end;
$$;

-- -------------------------------------------------------------- my_reports

create or replace function public.my_reports(p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid,
  target_type public.report_target_type,
  target_id uuid,
  reason public.report_reason,
  description text,
  status public.report_status,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.id, r.target_type, r.target_id, r.reason, r.description,
    r.status, r.created_at, r.updated_at, r.resolved_at
  from public.reports r
  where r.reporter_id = auth.uid()
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ------------------------------------------------------------- guard helper

-- Shared preconditions for every moderation write.
create or replace function public.assert_moderator_can_review(p_report uuid, p_actor uuid)
returns public.reports
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_report public.reports;
begin
  if not public.is_moderator(p_actor) then
    raise exception using errcode = '42501', message = 'MODERATOR_ONLY';
  end if;

  select * into v_report from public.reports r where r.id = p_report;
  if not found then
    raise exception using errcode = 'P0001', message = 'REPORT_NOT_FOUND';
  end if;
  if v_report.reporter_id = p_actor then
    raise exception using errcode = '42501', message = 'CANNOT_REVIEW_OWN_REPORT';
  end if;
  return v_report;
end;
$$;

-- ---------------------------------------------------------- assign report

create or replace function public.moderation_assign_report(
  p_report uuid,
  p_moderator uuid default auth.uid()
)
returns public.reports
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report public.reports;
  v_old_status public.report_status;
begin
  v_report := public.assert_moderator_can_review(p_report, v_uid);

  if v_report.status in ('DISMISSED', 'RESOLVED', 'ACTION_TAKEN') then
    raise exception using errcode = 'P0001', message = 'REPORT_CLOSED';
  end if;
  if p_moderator is null or not public.is_moderator(p_moderator) then
    raise exception using errcode = 'P0001', message = 'MODERATOR_NOT_ELIGIBLE';
  end if;

  v_old_status := v_report.status;

  update public.reports r
     set assigned_moderator_id = p_moderator,
         status = case when r.status = 'PENDING' then 'UNDER_REVIEW' else r.status end,
         updated_at = now()
   where r.id = p_report
   returning * into v_report;

  if v_old_status <> v_report.status then
    insert into public.report_status_events (report_id, from_status, to_status, changed_by)
    values (p_report, v_old_status, v_report.status, v_uid);
  end if;

  perform public.write_audit_event(
    v_uid, 'REPORT_ASSIGNED', 'REPORT', p_report::text,
    jsonb_build_object('moderator_id', p_moderator)
  );

  return v_report;
end;
$$;

-- --------------------------------------------------------- update status

create or replace function public.moderation_set_status(
  p_report uuid,
  p_status public.report_status
)
returns public.reports
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report public.reports;
  v_old public.report_status;
  v_allowed boolean := false;
begin
  v_report := public.assert_moderator_can_review(p_report, v_uid);
  v_old := v_report.status;

  if v_old = p_status then
    raise exception using errcode = 'P0001', message = 'INVALID_STATUS_TRANSITION';
  end if;

  v_allowed := case v_old
    when 'PENDING' then p_status in ('UNDER_REVIEW', 'DISMISSED', 'RESOLVED')
    when 'UNDER_REVIEW' then p_status in ('ACTION_TAKEN', 'DISMISSED', 'RESOLVED')
    when 'ACTION_TAKEN' then p_status in ('RESOLVED')
    else false
  end;

  if not v_allowed then
    raise exception using errcode = 'P0001', message = 'INVALID_STATUS_TRANSITION';
  end if;

  update public.reports r
     set status = p_status,
         updated_at = now(),
         resolved_at = case
           when p_status in ('ACTION_TAKEN', 'DISMISSED', 'RESOLVED') then now()
           else null
         end
   where r.id = p_report
   returning * into v_report;

  insert into public.report_status_events (report_id, from_status, to_status, changed_by)
  values (p_report, v_old, p_status, v_uid);

  perform public.write_audit_event(
    v_uid, 'REPORT_STATUS_CHANGED', 'REPORT', p_report::text,
    jsonb_build_object('from', v_old, 'to', p_status)
  );

  return v_report;
end;
$$;

-- --------------------------------------------------------- moderation action

create or replace function public.moderation_add_action(
  p_report uuid,
  p_action_type public.moderation_action_type,
  p_reason text,
  p_internal_note text default null,
  p_expires_at timestamptz default null
)
returns public.moderation_actions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report public.reports;
  v_target uuid;
  v_action public.moderation_actions;
  v_restriction uuid;
  v_old public.report_status;
  v_new public.report_status;
begin
  v_report := public.assert_moderator_can_review(p_report, v_uid);

  if v_report.status in ('DISMISSED', 'RESOLVED') then
    raise exception using errcode = 'P0001', message = 'REPORT_CLOSED';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception using errcode = 'P0001', message = 'REASON_REQUIRED';
  end if;
  if char_length(p_reason) > 1000 then
    raise exception using errcode = 'P0001', message = 'REASON_TOO_LONG';
  end if;
  if p_internal_note is not null and char_length(p_internal_note) > 2000 then
    raise exception using errcode = 'P0001', message = 'NOTE_TOO_LONG';
  end if;

  v_target := case
    when p_action_type in ('WARN_USER', 'RESTRICT_MESSAGING', 'SUSPEND_ACCOUNT')
      then v_report.reported_user_id
    else null
  end;

  if p_action_type in ('WARN_USER', 'RESTRICT_MESSAGING', 'SUSPEND_ACCOUNT')
     and v_target is null then
    raise exception using errcode = 'P0001', message = 'ACTION_NEEDS_TARGET_USER';
  end if;

  if p_action_type = 'REMOVE_CONTENT' and v_report.target_type <> 'MESSAGE' then
    raise exception using errcode = 'P0001', message = 'ACTION_NOT_VALID_FOR_TARGET';
  end if;

  -- Side effects first, so the action row can point at the created record.
  if p_action_type = 'RESTRICT_MESSAGING' then
    insert into public.account_restrictions (user_id, kind, reason, created_by, expires_at)
    values (v_target, 'MESSAGING', btrim(p_reason), v_uid, p_expires_at)
    returning id into v_restriction;
  elsif p_action_type = 'SUSPEND_ACCOUNT' then
    insert into public.account_restrictions (user_id, kind, reason, created_by, expires_at)
    values (v_target, 'ACCOUNT', btrim(p_reason), v_uid, p_expires_at)
    returning id into v_restriction;
  elsif p_action_type = 'REMOVE_CONTENT' then
    update public.messages m
       set deleted_at = coalesce(m.deleted_at, now()), updated_at = now()
     where m.id = v_report.target_id;
    v_restriction := v_report.target_id;
  end if;

  insert into public.moderation_actions (
    report_id, moderator_id, target_user_id, action_type, reason,
    internal_note, expires_at, related_record_id
  )
  values (
    p_report, v_uid, v_target, p_action_type, btrim(p_reason),
    nullif(btrim(coalesce(p_internal_note, '')), ''), p_expires_at,
    case when p_action_type in ('RESTRICT_MESSAGING', 'SUSPEND_ACCOUNT', 'REMOVE_CONTENT')
      then v_restriction else null end
  )
  returning * into v_action;

  v_old := v_report.status;
  v_new := case when p_action_type = 'DISMISS_REPORT' then 'DISMISSED' else 'ACTION_TAKEN' end;

  if v_old <> v_new then
    update public.reports r
       set status = v_new, updated_at = now(), resolved_at = now()
     where r.id = p_report;

    insert into public.report_status_events (report_id, from_status, to_status, changed_by)
    values (p_report, v_old, v_new, v_uid);
  end if;

  perform public.write_audit_event(
    v_uid, 'MODERATION_ACTION', 'REPORT', p_report::text,
    jsonb_build_object(
      'action_type', p_action_type,
      'target_user_id', v_target,
      'expires_at', p_expires_at
    )
  );

  return v_action;
end;
$$;

-- -------------------------------------------------------------- add note

create or replace function public.moderation_add_note(p_report uuid, p_note text)
returns public.moderation_notes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_note public.moderation_notes;
begin
  perform public.assert_moderator_can_review(p_report, v_uid);

  if p_note is null or char_length(btrim(p_note)) = 0 then
    raise exception using errcode = 'P0001', message = 'NOTE_REQUIRED';
  end if;
  if char_length(p_note) > 2000 then
    raise exception using errcode = 'P0001', message = 'NOTE_TOO_LONG';
  end if;

  insert into public.moderation_notes (report_id, author_id, note)
  values (p_report, v_uid, btrim(p_note))
  returning * into v_note;

  perform public.write_audit_event(
    v_uid, 'MODERATION_NOTE_ADDED', 'REPORT', p_report::text, '{}'::jsonb
  );

  return v_note;
end;
$$;

-- ------------------------------------------------------- revoke restriction

create or replace function public.revoke_account_restriction(p_restriction uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.account_restrictions;
begin
  if not public.is_administrator(v_uid) then
    raise exception using errcode = '42501', message = 'ADMIN_ONLY';
  end if;

  update public.account_restrictions r
     set revoked_at = now(), revoked_by = v_uid
   where r.id = p_restriction and r.revoked_at is null
   returning * into v_row;

  if not found then
    raise exception using errcode = 'P0001', message = 'RESTRICTION_NOT_FOUND';
  end if;

  perform public.write_audit_event(
    v_uid, 'RESTRICTION_REVOKED', 'USER', v_row.user_id::text,
    jsonb_build_object('restriction_id', v_row.id, 'kind', v_row.kind)
  );
end;
$$;

-- ---------------------------------------------------------- stats snapshot

create or replace function public.moderation_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if not public.is_moderator(v_uid) then
    raise exception using errcode = '42501', message = 'MODERATOR_ONLY';
  end if;

  select jsonb_build_object(
    'counts', jsonb_build_object(
      'pending', count(*) filter (where r.status = 'PENDING'),
      'under_review', count(*) filter (where r.status = 'UNDER_REVIEW'),
      'action_taken', count(*) filter (where r.status = 'ACTION_TAKEN'),
      'dismissed', count(*) filter (where r.status = 'DISMISSED'),
      'resolved', count(*) filter (where r.status = 'RESOLVED'),
      'assigned_to_me', count(*) filter (
        where r.assigned_moderator_id = v_uid and r.status in ('PENDING', 'UNDER_REVIEW')
      )
    ),
    'recent_actions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'report_id', a.report_id,
        'moderator_id', a.moderator_id,
        'target_user_id', a.target_user_id,
        'action_type', a.action_type,
        'reason', a.reason,
        'created_at', a.created_at,
        'expires_at', a.expires_at
      ) order by a.created_at desc)
      from (
        select * from public.moderation_actions order by created_at desc limit 10
      ) a
    ), '[]'::jsonb)
  )
  into v_result
  from public.reports r;

  return v_result;
end;
$$;
