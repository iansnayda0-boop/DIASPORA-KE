export const REPORT_REASONS = [
  'HARASSMENT',
  'SPAM',
  'IMPERSONATION',
  'INAPPROPRIATE_CONTENT',
  'SCAMS_OR_FRAUD',
  'HATE_OR_ABUSE',
  'THREATS_OR_INTIMIDATION',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_TARGET_TYPES = ['USER', 'PROFILE', 'MESSAGE', 'COMMUNITY', 'EVENT'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'ACTION_TAKEN',
  'DISMISSED',
  'RESOLVED',
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export interface BlockedUserRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  blocked_at: string;
}

export interface BlockedUserView {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  blockedAt: string;
}

export interface BlockRow {
  id: string;
  blocker_id: string;
  blocked_id: string;
  reason: string | null;
  created_at: string;
}

export interface MyReportRow {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  description: string | null;
  status: ReportStatus;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface MyReportView {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description: string | null;
  status: ReportStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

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

export const BLOCK_PAGE_SIZE = 50;
export const REPORT_PAGE_SIZE = 50;
