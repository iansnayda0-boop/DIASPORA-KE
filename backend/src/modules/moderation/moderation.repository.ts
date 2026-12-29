import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type { ReportReason, ReportStatus, ReportTargetType } from '../safety/safety.types.js';
import type { ModerationActionType } from './moderation.types.js';

const NOT_READY = 'The moderation tables are not set up on the server yet';

export function moderationError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The moderation request could not be completed',
): AppError {
  return mapPhaseError(
    error,
    NOT_READY,
    new AppError(500, 'MODERATION_STORE_ERROR', fallbackMessage),
  );
}

async function callRpc<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw moderationError(error, fallbackMessage);
  return data as T;
}

// --------------------------------------------------------------- reads

export interface ReportRow {
  id: string;
  reporter_id: string;
  reported_user_id: string | null;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  description: string | null;
  status: ReportStatus;
  assigned_moderator_id: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface ReportFilter {
  status?: ReportStatus;
  targetType?: ReportTargetType;
  reason?: ReportReason;
  assigned: 'all' | 'me' | 'unassigned';
  search?: string;
  sort: 'newest' | 'oldest';
  page: number;
  limit: number;
  viewerId: string;
}

export async function listReports(
  client: SupabaseClient,
  filter: ReportFilter,
): Promise<{ rows: ReportRow[]; total: number }> {
  let query = client.from('reports').select('*', { count: 'exact' });

  if (filter.status) query = query.eq('status', filter.status);
  if (filter.targetType) query = query.eq('target_type', filter.targetType);
  if (filter.reason) query = query.eq('reason', filter.reason);
  if (filter.assigned === 'me') query = query.eq('assigned_moderator_id', filter.viewerId);
  if (filter.assigned === 'unassigned') query = query.is('assigned_moderator_id', null);
  if (filter.search) {
    const like = `%${filter.search.replace(/[(),%_*]/g, ' ')}%`;
    query = query.or(`description.ilike.${like}`);
  }

  query = query.order('created_at', { ascending: filter.sort === 'oldest' });

  const from = (filter.page - 1) * filter.limit;
  const to = from + filter.limit - 1;

  const { data, error, count } = await query.range(from, to);
  if (error) throw moderationError(error, 'The report queue could not be loaded');

  return { rows: (data ?? []) as ReportRow[], total: count ?? 0 };
}

export async function getReport(
  client: SupabaseClient,
  reportId: string,
): Promise<ReportRow | null> {
  const { data, error } = await client
    .from('reports')
    .select('*')
    .eq('id', reportId)
    .maybeSingle();
  if (error) throw moderationError(error, 'The report could not be loaded');
  return (data as ReportRow | null) ?? null;
}

export interface EvidenceRow {
  kind: string;
  message_id: string | null;
  conversation_id: string | null;
  message_sender_id: string | null;
  content_snapshot: string | null;
  message_created_at: string | null;
  captured_at: string;
}

export async function getEvidence(
  client: SupabaseClient,
  reportId: string,
): Promise<EvidenceRow | null> {
  const { data, error } = await client
    .from('report_evidence')
    .select('kind, message_id, conversation_id, message_sender_id, content_snapshot, message_created_at, captured_at')
    .eq('report_id', reportId)
    .maybeSingle();
  if (error) throw moderationError(error, 'The report evidence could not be loaded');
  return (data as EvidenceRow | null) ?? null;
}

export interface ActionRow {
  id: string;
  report_id: string;
  moderator_id: string;
  target_user_id: string | null;
  action_type: ModerationActionType;
  reason: string;
  internal_note: string | null;
  created_at: string;
  expires_at: string | null;
  related_record_id: string | null;
}

export async function listActionsForReport(
  client: SupabaseClient,
  reportId: string,
): Promise<ActionRow[]> {
  const { data, error } = await client
    .from('moderation_actions')
    .select('*')
    .eq('report_id', reportId)
    .order('created_at', { ascending: false });
  if (error) throw moderationError(error, 'The moderation actions could not be loaded');
  return (data ?? []) as ActionRow[];
}

export async function listRecentActions(
  client: SupabaseClient,
  limit: number,
  offset: number,
): Promise<ActionRow[]> {
  const from = offset;
  const to = offset + limit - 1;
  const { data, error } = await client
    .from('moderation_actions')
    .select('*')
    .order('created_at', { ascending: false })
    .range(from, to);
  if (error) throw moderationError(error, 'The action history could not be loaded');
  return (data ?? []) as ActionRow[];
}

export interface NoteRow {
  id: string;
  author_id: string;
  note: string;
  created_at: string;
}

export async function listNotes(client: SupabaseClient, reportId: string): Promise<NoteRow[]> {
  const { data, error } = await client
    .from('moderation_notes')
    .select('id, author_id, note, created_at')
    .eq('report_id', reportId)
    .order('created_at', { ascending: true });
  if (error) throw moderationError(error, 'The notes could not be loaded');
  return (data ?? []) as NoteRow[];
}

export interface StatusEventRow {
  from_status: ReportStatus | null;
  to_status: ReportStatus;
  changed_at: string;
}

export async function listStatusEvents(
  client: SupabaseClient,
  reportId: string,
): Promise<StatusEventRow[]> {
  const { data, error } = await client
    .from('report_status_events')
    .select('from_status, to_status, changed_at')
    .eq('report_id', reportId)
    .order('changed_at', { ascending: true });
  if (error) throw moderationError(error, 'The status history could not be loaded');
  return (data ?? []) as StatusEventRow[];
}

export interface PersonRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
}

export async function readPeople(
  client: SupabaseClient,
  userIds: string[],
): Promise<Map<string, PersonRow>> {
  const map = new Map<string, PersonRow>();
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return map;

  const { data, error } = await client
    .from('profiles')
    .select('user_id, full_name, username, avatar_path')
    .in('user_id', unique);
  if (error) throw moderationError(error, 'The member details could not be loaded');

  for (const row of (data ?? []) as PersonRow[]) map.set(row.user_id, row);
  return map;
}

// -------------------------------------------------------------- targets

export async function moderationTarget(
  client: SupabaseClient,
  targetType: ReportTargetType,
  targetId: string,
): Promise<Record<string, unknown> | null> {
  return callRpc<Record<string, unknown> | null>(
    client,
    'moderation_target',
    { p_type: targetType, p_id: targetId },
    'The reported content could not be loaded',
  );
}

// -------------------------------------------------------------- writes

export async function assignReport(
  client: SupabaseClient,
  reportId: string,
  moderatorId: string | null,
): Promise<void> {
  await callRpc(client, 'moderation_assign_report', {
    p_report: reportId,
    p_moderator: moderatorId,
  }, 'The report could not be assigned');
}

export async function setStatus(
  client: SupabaseClient,
  reportId: string,
  status: ReportStatus,
): Promise<void> {
  await callRpc(client, 'moderation_set_status', {
    p_report: reportId,
    p_status: status,
  }, 'The report status could not be changed');
}

export async function addAction(
  client: SupabaseClient,
  reportId: string,
  input: {
    actionType: ModerationActionType;
    reason: string;
    internalNote: string | null;
    expiresAt: string | null;
  },
): Promise<ActionRow> {
  return callRpc<ActionRow>(client, 'moderation_add_action', {
    p_report: reportId,
    p_action_type: input.actionType,
    p_reason: input.reason,
    p_internal_note: input.internalNote,
    p_expires_at: input.expiresAt,
  }, 'The moderation action could not be recorded');
}

export async function addNote(
  client: SupabaseClient,
  reportId: string,
  note: string,
): Promise<void> {
  await callRpc(client, 'moderation_add_note', {
    p_report: reportId,
    p_note: note,
  }, 'The note could not be saved');
}

export async function stats(client: SupabaseClient): Promise<{
  counts: Record<string, number>;
  recent_actions: {
    id: string;
    report_id: string;
    moderator_id: string;
    target_user_id: string | null;
    action_type: ModerationActionType;
    reason: string;
    created_at: string;
    expires_at: string | null;
  }[];
}> {
  return callRpc(client, 'moderation_stats', {}, 'The dashboard statistics could not be loaded');
}

export async function setEventHidden(
  client: SupabaseClient,
  eventId: string,
  hidden: boolean,
  reason: string,
): Promise<Record<string, unknown>> {
  return callRpc(
    client,
    'moderation_set_event_hidden',
    { p_event: eventId, p_hidden: hidden, p_reason: reason },
    'The event visibility could not be changed',
  );
}

export async function revokeRestriction(
  client: SupabaseClient,
  restrictionId: string,
): Promise<void> {
  await callRpc(client, 'revoke_account_restriction', {
    p_restriction: restrictionId,
  }, 'The restriction could not be removed');
}
