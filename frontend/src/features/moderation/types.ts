import type {
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from '../safety/types';

export const MODERATION_ACTIONS = [
  { value: 'WARN_USER', label: 'Warn the member' },
  { value: 'RESTRICT_MESSAGING', label: 'Restrict messaging' },
  { value: 'SUSPEND_ACCOUNT', label: 'Suspend the account' },
  { value: 'REMOVE_CONTENT', label: 'Remove the reported message' },
  { value: 'DISMISS_REPORT', label: 'Dismiss the report' },
  { value: 'OTHER_APPROVED_ACTION', label: 'Other approved action' },
] as const;

export type ModerationActionType = (typeof MODERATION_ACTIONS)[number]['value'];

export interface PersonRef {
  userId: string;
  displayName: string;
  username: string | null;
}

export interface ReportListItem {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  status: ReportStatus;
  createdAt: string;
  updatedAt: string;
  assignedModeratorId: string | null;
  reportedUser: PersonRef | null;
}

export interface ReportQueuePage {
  items: ReportListItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface TargetView {
  type: ReportTargetType;
  id: string;
  title: string;
  subtitle: string | null;
  meta: Record<string, string | number | boolean | null>;
}

export interface EvidenceView {
  kind: string;
  messageId: string | null;
  conversationId: string | null;
  senderId: string | null;
  content: string | null;
  messageCreatedAt: string | null;
  capturedAt: string;
}

export interface ModerationActionView {
  id: string;
  moderatorId: string;
  targetUserId: string | null;
  actionType: ModerationActionType;
  reason: string;
  internalNote: string | null;
  createdAt: string;
  expiresAt: string | null;
  relatedRecordId: string | null;
}

export interface ModerationNoteView {
  id: string;
  authorId: string;
  authorName: string;
  note: string;
  createdAt: string;
}

export interface ReportDetail {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description: string | null;
  status: ReportStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  reporter: PersonRef;
  reportedUser: PersonRef | null;
  assignedModeratorId: string | null;
  assignedModeratorName: string | null;
  canReview: boolean;
  target: TargetView;
  evidence: EvidenceView | null;
  actions: ModerationActionView[];
  notes: ModerationNoteView[];
  history: { fromStatus: ReportStatus | null; toStatus: ReportStatus; changedAt: string }[];
}

export interface ModerationStats {
  counts: {
    pending: number;
    underReview: number;
    actionTaken: number;
    dismissed: number;
    resolved: number;
    assignedToMe: number;
  };
  recentActions: {
    id: string;
    reportId: string;
    moderatorId: string;
    targetUserId: string | null;
    actionType: ModerationActionType;
    reason: string;
    createdAt: string;
    expiresAt: string | null;
  }[];
}

export interface ActionHistoryItem {
  id: string;
  reportId: string;
  moderatorId: string;
  moderatorName: string;
  targetUserId: string | null;
  actionType: ModerationActionType;
  reason: string;
  createdAt: string;
  expiresAt: string | null;
  relatedRecordId: string | null;
}
