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

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  CONNECTIONS: 'Connections',
  COMMUNITIES: 'Communities',
  EVENTS: 'Events',
  MESSAGING: 'Messages',
  MODERATION: 'Moderation',
  ACCOUNT: 'Account',
  SYSTEM: 'System',
};

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
  readAt: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
}

export interface UnreadCounts {
  unreadCount: number;
  byCategory: Record<string, number>;
  byType: Record<string, number>;
}

export interface NotificationPage {
  items: NotificationItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  connections: boolean;
  communities: boolean;
  events: boolean;
  messages: boolean;
  statuses: boolean;
  moderation: boolean;
  system: boolean;
  alwaysOnCategories: NotificationCategory[];
  updatedAt: string | null;
}

export type NotificationPreferenceKey = Exclude<
  keyof NotificationPreferences,
  'alwaysOnCategories' | 'updatedAt'
>;

export interface NotificationListParams {
  page?: number;
  limit?: number;
  unread?: boolean;
  category?: NotificationCategory;
}
