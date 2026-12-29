import { apiRequest } from '../../../services/api';
import type { ReportReason, ReportStatus, ReportTargetType } from '../../safety/types';
import type {
  ActionHistoryItem,
  ModerationActionType,
  ModerationStats,
  ReportDetail,
  ReportQueuePage,
} from '../types';

export interface QueueFilters {
  status?: ReportStatus;
  targetType?: ReportTargetType;
  reason?: ReportReason;
  assigned?: 'all' | 'me' | 'unassigned';
  q?: string;
  sort?: 'newest' | 'oldest';
  page?: number;
  limit?: number;
}

export function listReports(filters: QueueFilters, signal?: AbortSignal): Promise<ReportQueuePage> {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.targetType) params.set('targetType', filters.targetType);
  if (filters.reason) params.set('reason', filters.reason);
  params.set('assigned', filters.assigned ?? 'all');
  if (filters.q) params.set('q', filters.q);
  params.set('sort', filters.sort ?? 'newest');
  params.set('page', String(filters.page ?? 1));
  params.set('limit', String(filters.limit ?? 20));
  return apiRequest<ReportQueuePage>(`/moderation/reports?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function getReport(id: string, signal?: AbortSignal): Promise<ReportDetail> {
  return apiRequest<ReportDetail>(`/moderation/reports/${id}`, { auth: true, signal });
}

export function assignReport(id: string, moderatorId?: string): Promise<ReportDetail> {
  return apiRequest<ReportDetail>(`/moderation/reports/${id}/assign`, {
    method: 'PATCH',
    body: moderatorId ? { moderatorId } : {},
    auth: true,
  });
}

export function setStatus(id: string, status: ReportStatus): Promise<ReportDetail> {
  return apiRequest<ReportDetail>(`/moderation/reports/${id}/status`, {
    method: 'PATCH',
    body: { status },
    auth: true,
  });
}

export function addAction(
  id: string,
  input: {
    actionType: ModerationActionType;
    reason: string;
    internalNote?: string;
    expiresAt?: string;
  },
): Promise<ReportDetail> {
  return apiRequest<ReportDetail>(`/moderation/reports/${id}/actions`, {
    method: 'POST',
    body: input,
    auth: true,
  });
}

export function addNote(id: string, note: string): Promise<ReportDetail> {
  return apiRequest<ReportDetail>(`/moderation/reports/${id}/notes`, {
    method: 'POST',
    body: { note },
    auth: true,
  });
}

export function getStats(signal?: AbortSignal): Promise<ModerationStats> {
  return apiRequest<ModerationStats>('/moderation/stats', { auth: true, signal });
}

export function actionHistory(page = 1, signal?: AbortSignal): Promise<{
  items: ActionHistoryItem[];
  pagination: { page: number; limit: number; hasMore: boolean };
}> {
  return apiRequest(`/moderation/actions?page=${page}&limit=20`, { auth: true, signal });
}

export function setEventHidden(
  eventId: string,
  hidden: boolean,
  reason: string,
): Promise<unknown> {
  return apiRequest(`/moderation/events/${encodeURIComponent(eventId)}/${hidden ? 'hide' : 'restore'}`, {
    method: 'POST',
    body: { reason },
    auth: true,
  });
}
