export const REPORT_REASONS = [
  { value: 'HARASSMENT', label: 'Harassment' },
  { value: 'SPAM', label: 'Spam' },
  { value: 'IMPERSONATION', label: 'Impersonation' },
  { value: 'INAPPROPRIATE_CONTENT', label: 'Inappropriate content' },
  { value: 'SCAMS_OR_FRAUD', label: 'Scams or fraud' },
  { value: 'HATE_OR_ABUSE', label: 'Hate or abuse' },
  { value: 'THREATS_OR_INTIMIDATION', label: 'Threats or intimidation' },
  { value: 'OTHER', label: 'Other' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

export const REPORT_TARGET_TYPES = ['USER', 'PROFILE', 'MESSAGE', 'COMMUNITY', 'EVENT'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export type ReportStatus = 'PENDING' | 'UNDER_REVIEW' | 'ACTION_TAKEN' | 'DISMISSED' | 'RESOLVED';

export interface BlockedUser {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  blockedAt: string;
}

export interface BlockedUserPage {
  items: BlockedUser[];
  pagination: { page: number; limit: number; hasMore: boolean };
}

export interface MyReport {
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

export interface MyReportPage {
  items: MyReport[];
  pagination: { page: number; limit: number; hasMore: boolean };
}

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  PENDING: 'Waiting for review',
  UNDER_REVIEW: 'Under review',
  ACTION_TAKEN: 'Action taken',
  DISMISSED: 'Dismissed',
  RESOLVED: 'Resolved',
};

export const REPORT_REASON_LABELS: Record<ReportReason, string> = Object.fromEntries(
  REPORT_REASONS.map((reason) => [reason.value, reason.label]),
) as Record<ReportReason, string>;
