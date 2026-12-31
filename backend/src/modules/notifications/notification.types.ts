export const NOTIFICATION_CATEGORIES = [
  'CONNECTIONS',
  'COMMUNITIES',
  'EVENTS',
  'MESSAGING',
  'MODERATION',
  'ACCOUNT',
  'SYSTEM',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_TYPES = [
  'CONNECTION_REQUEST',
  'CONNECTION_ACCEPTED',
  'COMMUNITY_JOIN_REQUEST',
  'COMMUNITY_REQUEST_APPROVED',
  'COMMUNITY_REQUEST_REJECTED',
  'COMMUNITY_MEMBER_REMOVED',
  'COMMUNITY_UPDATE',
  'COMMUNITY_OWNERSHIP',
  'EVENT_CREATED',
  'EVENT_UPDATED',
  'EVENT_CANCELLED',
  'EVENT_RSVP_CONFIRMED',
  'EVENT_RSVP_CANCELLED',
  'EVENT_REGISTRATION_PENDING',
  'EVENT_REGISTRATION_WAITLISTED',
  'EVENT_REGISTRATION_APPROVED',
  'EVENT_REGISTRATION_REJECTED',
  'EVENT_WAITLIST_PROMOTED',
  'EVENT_REMINDER',
  'EVENT_ANNOUNCEMENT',
  'MESSAGE_RECEIVED',
  'REPORT_STATUS_CHANGED',
  'MODERATION_WARNING',
  'MODERATION_RESTRICTION',
  'MODERATION_SUSPENSION',
  'MODERATION_CONTENT_REMOVED',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_RESTORED',
  'SYSTEM_ANNOUNCEMENT',
  'STATUS_REACTION',
  'STATUS_REPLY',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationRow {
  id: string;
  user_id: string;
  category: NotificationCategory;
  type: NotificationType;
  title: string;
  body: string;
  link_path: string | null;
  read_at: string | null;
  deleted_at: string | null;
  related_entity_type: string | null;
  related_entity_id: string | null;
  dedupe_key: string | null;
  created_at: string;
}

export interface NotificationView {
  id: string;
  category: NotificationCategory;
  type: NotificationType;
  title: string;
  body: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
  readAt: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
}

export interface NotificationPage {
  items: NotificationView[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface UnreadCountView {
  unreadCount: number;
}

export interface UnreadCountsView {
  unreadCount: number;
  byCategory: Record<string, number>;
  byType: Record<string, number>;
}

export interface NotificationPreferenceRow {
  user_id: string;
  in_app_enabled: boolean;
  email_enabled: boolean;
  connections: boolean;
  communities: boolean;
  events: boolean;
  messages: boolean;
  statuses: boolean;
  moderation: boolean;
  system: boolean;
  updated_at: string;
}

export interface NotificationPreferencesView {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  connections: boolean;
  communities: boolean;
  events: boolean;
  messages: boolean;
  statuses: boolean;
  moderation: boolean;
  system: boolean;
  /** Categories that are always delivered and cannot be turned off. */
  alwaysOnCategories: NotificationCategory[];
  updatedAt: string | null;
}

/** Content built by the template service from server-side data only. */
export interface NotificationContent {
  category: NotificationCategory;
  type: NotificationType;
  title: string;
  body: string;
  linkPath: string | null;
}

export interface NotifyInput {
  recipientId: string;
  content: NotificationContent;
  dedupeKey?: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
}

export interface NotifyResult {
  notificationId: string | null;
  duplicate: boolean;
  emailQueued: boolean;
  skipped: boolean;
}

export interface EmailOutboxRow {
  id: string;
  user_id: string;
  notification_id: string | null;
  category: NotificationCategory;
  notification_type: NotificationType;
  dedupe_key: string | null;
  subject: string;
  body: string;
  link_path: string | null;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED';
  attempts: number;
  max_attempts: number;
  next_attempt_at: string;
  locked_at: string | null;
  provider_message_id: string | null;
  last_error: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DispatchStats {
  processed: number;
  sent: number;
  retried: number;
  failed: number;
  skipped: number;
}

export const NOTIFICATION_PAGE_SIZE = 20;
