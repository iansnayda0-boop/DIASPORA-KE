import { createUserClient } from '../../config/supabase.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import { AppError } from '../../utils/AppError.js';
import * as repository from './moderation.repository.js';
import {
  triggerModerationAction,
  triggerReportStatusChanged,
} from '../notifications/services/notificationTriggers.service.js';
import type {
  ModerationStats,
  ReportDetail,
  ReportQueuePage,
  TargetView,
} from './moderation.types.js';
import type {
  ModerationActionInput,
  ModerationActionsQuery,
  ModerationQueueQuery,
} from './moderation.validation.js';
import type { ReportTargetType } from '../safety/safety.types.js';

const DEFAULT_NAME = 'Diaspora member';

function displayName(row: { full_name: string | null; username: string | null } | undefined) {
  return row?.full_name ?? row?.username ?? DEFAULT_NAME;
}

function targetView(
  type: ReportTargetType,
  id: string,
  raw: Record<string, unknown> | null,
): TargetView {
  const data = raw ?? {};

  if (type === 'USER' || type === 'PROFILE') {
    const name = (data.full_name as string | null) ?? (data.username as string | null);
    return {
      type,
      id,
      title: name ?? DEFAULT_NAME,
      subtitle: (data.occupation as string | null) ?? null,
      meta: {
        city: (data.city as string | null) ?? null,
        country: (data.country as string | null) ?? null,
        visibility: (data.visibility as string | null) ?? null,
        discoverable: Boolean(data.discoverable),
      },
    };
  }

  if (type === 'MESSAGE') {
    return {
      type,
      id,
      title: 'Message',
      subtitle: null,
      meta: {
        messageId: (data.message_id as string | null) ?? id,
        senderId: (data.sender_id as string | null) ?? null,
        createdAt: (data.created_at as string | null) ?? null,
        deletedAt: (data.deleted_at as string | null) ?? null,
      },
    };
  }

  if (type === 'COMMUNITY') {
    return {
      type,
      id,
      title: (data.name as string | null) ?? 'Community',
      subtitle: [data.city, data.country].filter(Boolean).join(', ') || null,
      meta: {
        slug: (data.slug as string | null) ?? null,
        visibility: (data.visibility as string | null) ?? null,
        memberCount: (data.member_count as number | null) ?? null,
      },
    };
  }

  return {
    type,
    id,
    title: (data.title as string | null) ?? 'Event',
    subtitle: [data.city, data.country].filter(Boolean).join(', ') || null,
    meta: {
      startAt: (data.start_at as string | null) ?? null,
      status: (data.status as string | null) ?? null,
      visibility: (data.visibility as string | null) ?? null,
      attendeeCount: (data.attendee_count as number | null) ?? null,
    },
  };
}

export async function listReports(
  viewer: AuthenticatedUser,
  query: ModerationQueueQuery,
): Promise<ReportQueuePage> {
  const client = createUserClient(viewer.accessToken);
  const result = await repository.listReports(client, {
    status: query.status,
    targetType: query.targetType,
    reason: query.reason,
    assigned: query.assigned,
    search: query.q,
    sort: query.sort,
    page: query.page,
    limit: query.limit,
    viewerId: viewer.id,
  });

  const people = await repository.readPeople(
    client,
    result.rows
      .map((row) => row.reported_user_id)
      .filter((value): value is string => Boolean(value)),
  );

  return {
    items: result.rows.map((row) => {
      const person = row.reported_user_id ? people.get(row.reported_user_id) : undefined;
      return {
        id: row.id,
        targetType: row.target_type,
        targetId: row.target_id,
        reason: row.reason,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        assignedModeratorId: row.assigned_moderator_id,
        reportedUser: row.reported_user_id
          ? {
              userId: row.reported_user_id,
              displayName: displayName(person),
              username: person?.username ?? null,
            }
          : null,
      };
    }),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: result.total,
      totalPages: result.total === 0 ? 0 : Math.ceil(result.total / query.limit),
    },
  };
}

export async function getReportDetail(
  viewer: AuthenticatedUser,
  reportId: string,
): Promise<ReportDetail> {
  const client = createUserClient(viewer.accessToken);
  const report = await repository.getReport(client, reportId);
  if (!report) throw AppError.notFound('That report was not found');

  const [evidence, actions, notes, history, target] = await Promise.all([
    repository.getEvidence(client, reportId),
    repository.listActionsForReport(client, reportId),
    repository.listNotes(client, reportId),
    repository.listStatusEvents(client, reportId),
    repository.moderationTarget(client, report.target_type, report.target_id),
  ]);

  const people = await repository.readPeople(client, [
    report.reporter_id,
    report.reported_user_id ?? '',
    report.assigned_moderator_id ?? '',
    ...notes.map((note) => note.author_id),
  ]);

  const reporter = people.get(report.reporter_id);
  const reported = report.reported_user_id ? people.get(report.reported_user_id) : undefined;
  const assigned = report.assigned_moderator_id
    ? people.get(report.assigned_moderator_id)
    : undefined;

  return {
    id: report.id,
    targetType: report.target_type,
    targetId: report.target_id,
    reason: report.reason,
    description: report.description,
    status: report.status,
    createdAt: report.created_at,
    updatedAt: report.updated_at,
    resolvedAt: report.resolved_at,
    reporter: {
      userId: report.reporter_id,
      displayName: displayName(reporter),
      username: reporter?.username ?? null,
    },
    reportedUser: report.reported_user_id
      ? {
          userId: report.reported_user_id,
          displayName: displayName(reported),
          username: reported?.username ?? null,
        }
      : null,
    assignedModeratorId: report.assigned_moderator_id,
    assignedModeratorName: assigned ? displayName(assigned) : null,
    // Conflict of interest: a moderator never reviews their own report.
    canReview: report.reporter_id !== viewer.id,
    target: targetView(report.target_type, report.target_id, target),
    evidence: evidence
      ? {
          kind: evidence.kind,
          messageId: evidence.message_id,
          conversationId: evidence.conversation_id,
          senderId: evidence.message_sender_id,
          content: evidence.content_snapshot,
          messageCreatedAt: evidence.message_created_at,
          capturedAt: evidence.captured_at,
        }
      : null,
    actions: actions.map((action) => ({
      id: action.id,
      moderatorId: action.moderator_id,
      targetUserId: action.target_user_id,
      actionType: action.action_type,
      reason: action.reason,
      internalNote: action.internal_note,
      createdAt: action.created_at,
      expiresAt: action.expires_at,
      relatedRecordId: action.related_record_id,
    })),
    notes: notes.map((note) => ({
      id: note.id,
      authorId: note.author_id,
      authorName: displayName(people.get(note.author_id)),
      note: note.note,
      createdAt: note.created_at,
    })),
    history: history.map((row) => ({
      fromStatus: row.from_status,
      toStatus: row.to_status,
      changedAt: row.changed_at,
    })),
  };
}

export async function assignReport(
  viewer: AuthenticatedUser,
  reportId: string,
  moderatorId: string | null,
): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  await repository.assignReport(client, reportId, moderatorId);
}

export async function setReportStatus(
  viewer: AuthenticatedUser,
  reportId: string,
  status: Parameters<typeof repository.setStatus>[2],
): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  await repository.setStatus(client, reportId, status);
  const report = await repository.getReport(client, reportId);
  if (
    report &&
    ['ACTION_TAKEN', 'DISMISSED', 'RESOLVED'].includes(report.status)
  ) {
    await triggerReportStatusChanged({
      reportId,
      reporterId: report.reporter_id,
      status: report.status,
    });
  }
}

export async function performAction(
  viewer: AuthenticatedUser,
  reportId: string,
  input: ModerationActionInput,
): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  const action = await repository.addAction(client, reportId, {
    actionType: input.actionType,
    reason: input.reason,
    internalNote: input.internalNote ?? null,
    expiresAt: input.expiresAt ?? null,
  });

  await triggerModerationAction({
    actionId: action.id,
    reportId,
    targetUserId: action.target_user_id,
    actionType: action.action_type,
    reason: action.reason,
  });

  const report = await repository.getReport(client, reportId);
  if (report && ['ACTION_TAKEN', 'DISMISSED', 'RESOLVED'].includes(report.status)) {
    await triggerReportStatusChanged({
      reportId,
      reporterId: report.reporter_id,
      status: report.status,
    });
  }
}

export async function addNote(
  viewer: AuthenticatedUser,
  reportId: string,
  note: string,
): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  await repository.addNote(client, reportId, note);
}

export async function stats(viewer: AuthenticatedUser): Promise<ModerationStats> {
  const client = createUserClient(viewer.accessToken);
  const result = await repository.stats(client);
  return {
    counts: {
      pending: Number(result.counts.pending ?? 0),
      underReview: Number(result.counts.under_review ?? 0),
      actionTaken: Number(result.counts.action_taken ?? 0),
      dismissed: Number(result.counts.dismissed ?? 0),
      resolved: Number(result.counts.resolved ?? 0),
      assignedToMe: Number(result.counts.assigned_to_me ?? 0),
    },
    recentActions: (result.recent_actions ?? []).map((action) => ({
      id: action.id,
      reportId: action.report_id,
      moderatorId: action.moderator_id,
      targetUserId: action.target_user_id,
      actionType: action.action_type,
      reason: action.reason,
      createdAt: action.created_at,
      expiresAt: action.expires_at,
    })),
  };
}

export async function actionHistory(
  viewer: AuthenticatedUser,
  query: ModerationActionsQuery,
) {
  const client = createUserClient(viewer.accessToken);
  const offset = (query.page - 1) * query.limit;
  const rows = await repository.listRecentActions(client, query.limit, offset);
  const people = await repository.readPeople(
    client,
    rows.map((row) => row.moderator_id),
  );

  return {
    items: rows.map((row) => ({
      id: row.id,
      reportId: row.report_id,
      moderatorId: row.moderator_id,
      moderatorName: displayName(people.get(row.moderator_id)),
      targetUserId: row.target_user_id,
      actionType: row.action_type,
      reason: row.reason,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      relatedRecordId: row.related_record_id,
    })),
    pagination: { page: query.page, limit: query.limit, hasMore: rows.length === query.limit },
  };
}

export async function setEventHidden(
  viewer: AuthenticatedUser,
  eventId: string,
  hidden: boolean,
  reason: string,
): Promise<Record<string, unknown>> {
  const client = createUserClient(viewer.accessToken);
  return repository.setEventHidden(client, eventId, hidden, reason);
}

export async function revokeRestriction(
  viewer: AuthenticatedUser,
  restrictionId: string,
): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  await repository.revokeRestriction(client, restrictionId);
}
