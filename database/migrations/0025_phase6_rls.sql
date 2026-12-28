-- 0025: Row Level Security and privileges for Phase 6.
--
-- Clients can read only what they own. Every write goes through a security
-- definer function. There is no insert, update or delete grant on any Phase 6
-- table for authenticated users, so a direct PostgREST write fails.

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.report_evidence enable row level security;
alter table public.report_status_events enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.moderation_notes enable row level security;
alter table public.account_restrictions enable row level security;
alter table public.audit_events enable row level security;

-- --------------------------------------------------------------- privileges

revoke all on public.conversations from anon;
revoke all on public.conversation_members from anon;
revoke all on public.messages from anon;
revoke all on public.blocks from anon;
revoke all on public.reports from anon;
revoke all on public.report_evidence from anon;
revoke all on public.report_status_events from anon;
revoke all on public.moderation_actions from anon;
revoke all on public.moderation_notes from anon;
revoke all on public.account_restrictions from anon;
revoke all on public.audit_events from anon;

grant select on public.conversations to authenticated;
grant select on public.conversation_members to authenticated;
grant select on public.messages to authenticated;
grant select (id, blocker_id, blocked_id, created_at) on public.blocks to authenticated;
grant select on public.reports to authenticated;
grant select on public.report_evidence to authenticated;
grant select on public.report_status_events to authenticated;
-- internal_note stays out of the column grant: a warned user sees the action,
-- not the moderator's private working note.
grant select (
  id, report_id, moderator_id, target_user_id, action_type, reason,
  created_at, expires_at, related_record_id
) on public.moderation_actions to authenticated;
grant select on public.moderation_notes to authenticated;
grant select on public.account_restrictions to authenticated;
grant select on public.audit_events to authenticated;

-- No insert, update or delete grant above: writes are function-only.

-- ---------------------------------------------------------------- policies

drop policy if exists "conversations: read as member" on public.conversations;
create policy "conversations: read as member"
  on public.conversations for select
  to authenticated
  using (
    exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = id and cm.user_id = auth.uid()
    )
  );

drop policy if exists "conversation members: read own row" on public.conversation_members;
create policy "conversation members: read own row"
  on public.conversation_members for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "messages: read as member" on public.messages;
create policy "messages: read as member"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()
    )
  );

drop policy if exists "blocks: read own" on public.blocks;
create policy "blocks: read own"
  on public.blocks for select
  to authenticated
  using (blocker_id = auth.uid());

drop policy if exists "reports: read own or moderate" on public.reports;
create policy "reports: read own or moderate"
  on public.reports for select
  to authenticated
  using (reporter_id = auth.uid() or public.is_moderator(auth.uid()));

drop policy if exists "report evidence: moderators only" on public.report_evidence;
create policy "report evidence: moderators only"
  on public.report_evidence for select
  to authenticated
  using (public.is_moderator(auth.uid()));

drop policy if exists "report status events: moderators only" on public.report_status_events;
create policy "report status events: moderators only"
  on public.report_status_events for select
  to authenticated
  using (public.is_moderator(auth.uid()));

drop policy if exists "moderation actions: moderator or target" on public.moderation_actions;
create policy "moderation actions: moderator or target"
  on public.moderation_actions for select
  to authenticated
  using (public.is_moderator(auth.uid()) or target_user_id = auth.uid());

drop policy if exists "moderation notes: moderators only" on public.moderation_notes;
create policy "moderation notes: moderators only"
  on public.moderation_notes for select
  to authenticated
  using (public.is_moderator(auth.uid()));

drop policy if exists "account restrictions: own or moderator" on public.account_restrictions;
create policy "account restrictions: own or moderator"
  on public.account_restrictions for select
  to authenticated
  using (user_id = auth.uid() or public.is_moderator(auth.uid()));

drop policy if exists "audit events: moderators only" on public.audit_events;
create policy "audit events: moderators only"
  on public.audit_events for select
  to authenticated
  using (public.is_moderator(auth.uid()));

-- --------------------------------------------------------------- functions

revoke all on function public.hidden_pair(uuid, uuid) from public, anon;
revoke all on function public.blocked_user_ids() from public, anon;
revoke all on function public.block_user(uuid, text) from public, anon;
revoke all on function public.unblock_user(uuid) from public, anon;
revoke all on function public.list_blocked_users(integer, integer) from public, anon;
revoke all on function public.conversation_can_send(uuid, uuid) from public, anon;
revoke all on function public.start_conversation(uuid) from public, anon;
revoke all on function public.send_message(uuid, text) from public, anon;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
revoke all on function public.list_conversations(integer, integer) from public, anon;
revoke all on function public.get_conversation(uuid) from public, anon;
revoke all on function public.list_messages(uuid, timestamptz, uuid, integer) from public, anon;
revoke all on function public.delete_own_message(uuid) from public, anon;
revoke all on function public.is_moderator(uuid) from public, anon;
revoke all on function public.is_administrator(uuid) from public, anon;
revoke all on function public.is_account_suspended(uuid) from public, anon;
revoke all on function public.is_messaging_restricted(uuid) from public, anon;
revoke all on function public.active_restriction(uuid, public.restriction_kind) from public, anon;
revoke all on function public.submit_report(public.report_target_type, uuid, public.report_reason, text) from public, anon;
revoke all on function public.my_reports(integer, integer) from public, anon;
revoke all on function public.assert_moderator_can_review(uuid, uuid) from public, anon, authenticated;
revoke all on function public.moderation_assign_report(uuid, uuid) from public, anon;
revoke all on function public.moderation_set_status(uuid, public.report_status) from public, anon;
revoke all on function public.moderation_add_action(uuid, public.moderation_action_type, text, text, timestamptz) from public, anon;
revoke all on function public.moderation_add_note(uuid, text) from public, anon;
revoke all on function public.moderation_stats() from public, anon;
revoke all on function public.revoke_account_restriction(uuid) from public, anon;
-- Internal writer: no client role may call it.
revoke all on function public.write_audit_event(uuid, text, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.hidden_pair(uuid, uuid) to authenticated;
grant execute on function public.blocked_user_ids() to authenticated;
grant execute on function public.block_user(uuid, text) to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;
grant execute on function public.list_blocked_users(integer, integer) to authenticated;
grant execute on function public.start_conversation(uuid) to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.list_conversations(integer, integer) to authenticated;
grant execute on function public.get_conversation(uuid) to authenticated;
grant execute on function public.list_messages(uuid, timestamptz, uuid, integer) to authenticated;
grant execute on function public.delete_own_message(uuid) to authenticated;
grant execute on function public.is_moderator(uuid) to authenticated;
grant execute on function public.is_administrator(uuid) to authenticated;
grant execute on function public.is_account_suspended(uuid) to authenticated;
grant execute on function public.is_messaging_restricted(uuid) to authenticated;
grant execute on function public.active_restriction(uuid, public.restriction_kind) to authenticated;
grant execute on function public.submit_report(public.report_target_type, uuid, public.report_reason, text) to authenticated;
grant execute on function public.my_reports(integer, integer) to authenticated;
grant execute on function public.moderation_assign_report(uuid, uuid) to authenticated;
grant execute on function public.moderation_set_status(uuid, public.report_status) to authenticated;
grant execute on function public.moderation_add_action(uuid, public.moderation_action_type, text, text, timestamptz) to authenticated;
grant execute on function public.moderation_add_note(uuid, text) to authenticated;
grant execute on function public.moderation_stats() to authenticated;
grant execute on function public.revoke_account_restriction(uuid) to authenticated;
