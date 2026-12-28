import type {
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from '../safety/safety.types.js';

export const MODERATION_ACTIONS = [
  'WARN_USER',
  'RESTRICT_MESSAGING',
  'SUSPEND_ACCOUNT',
  'REMOVE_CONTENT',
  'DISMISS_REPORT',
  'OTHER_APPROVED_ACTION',
] as const;
export type ModerationActionType = (typeof MODERATION_ACTIONS)[number];

export interface ReporterRef {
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
  reportedUser: ReporterRef | null;
}

export interface ReportQueuePage {
  items: ReportListItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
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

export interface TargetView {
  type: ReportTargetType;
  id: string;
  title: string;
  subtitle: string | null;
  meta: Record<string, string | number | boolean | null>;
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

export interface StatusEventView {
  fromStatus: ReportStatus | null;
  toStatus: ReportStatus;
  changedAt: string;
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
  reporter: ReporterRef;
  reportedUser: ReporterRef | null;
  assignedModeratorId: string | null;
  assignedModeratorName: string | null;
  canReview: boolean;
  target: TargetView;
  evidence: EvidenceView | null;
  actions: ModerationActionView[];
  notes: ModerationNoteView[];
  history: StatusEventView[];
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

export const MODERATION_PAGE_SIZE = 20;
