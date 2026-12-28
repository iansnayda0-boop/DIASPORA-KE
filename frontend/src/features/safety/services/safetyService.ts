import { apiRequest } from '../../../services/api';
import type {
  BlockedUserPage,
  MyReportPage,
  ReportReason,
  ReportTargetType,
} from '../types';

export function blockUser(blockedId: string, reason?: string): Promise<{ blockId: string }> {
  return apiRequest<{ blockId: string }>('/blocks', {
    method: 'POST',
    body: { blockedId, ...(reason ? { reason } : {}) },
    auth: true,
  });
}

export function unblockUser(userId: string): Promise<{ blockedId: string }> {
  return apiRequest<{ blockedId: string }>(`/blocks/${userId}`, { method: 'DELETE', auth: true });
}

export function listBlocked(page = 1, signal?: AbortSignal): Promise<BlockedUserPage> {
  return apiRequest<BlockedUserPage>(`/blocks?page=${page}&limit=50`, { auth: true, signal });
}

export function submitReport(input: {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description?: string;
}): Promise<{ id: string; status: string }> {
  return apiRequest<{ id: string; status: string }>('/reports', {
    method: 'POST',
    body: input,
    auth: true,
  });
}

export function myReports(page = 1, signal?: AbortSignal): Promise<MyReportPage> {
  return apiRequest<MyReportPage>(`/reports/me?page=${page}&limit=50`, { auth: true, signal });
}
