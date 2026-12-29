export const CONNECTION_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'CANCELLED',
  'REMOVED',
] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const CONNECTION_BOXES = ['all', 'received', 'sent'] as const;
export type ConnectionBox = (typeof CONNECTION_BOXES)[number];

export interface ConnectionRequestRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  status: ConnectionStatus;
  pair_low: string;
  pair_high: string;
  created_at: string;
  updated_at: string;
  responded_at: string | null;
  accepted_at: string | null;
  rejected_at: string | null;
  cancelled_at: string | null;
  removed_at: string | null;
}

export interface ConnectionPerson {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
}

export interface ConnectionSummary {
  requestId: string;
  direction: 'INCOMING' | 'OUTGOING';
  status: ConnectionStatus;
  createdAt: string;
  respondedAt: string | null;
  acceptedAt: string | null;
  other: ConnectionPerson;
}

export interface ConnectionPage {
  items: ConnectionSummary[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface ConnectionSuggestion {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  score: number;
  sharedInterests: number;
  sharedCommunities: number;
  reasons: string[];
}

export interface SuggestionPage {
  items: ConnectionSuggestion[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface ConnectionStatusView {
  requestId: string | null;
  status: ConnectionStatus | null;
  direction: 'INCOMING' | 'OUTGOING' | null;
}

export const CONNECTION_PAGE_SIZE = 20;
export const SUGGESTION_PAGE_SIZE = 12;
