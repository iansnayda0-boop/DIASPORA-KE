export type ConnectionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'REMOVED';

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
