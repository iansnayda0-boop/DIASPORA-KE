import type { Interest, ProfileVisibility } from '../../types';

export type ConnectionState =
  | 'NOT_CONNECTED'
  | 'REQUEST_SENT'
  | 'REQUEST_RECEIVED'
  | 'CONNECTED'
  | 'BLOCKED';

export interface ConnectionStateView {
  status: ConnectionState;
  requestId: string | null;
  direction: 'INCOMING' | 'OUTGOING' | null;
}

export interface PersonSummary {
  userId: string;
  fullName: string | null;
  username: string | null;
  countryOfResidence: string | null;
  cityOfResidence: string | null;
  occupation: string | null;
  bio: string | null;
  languages: string[];
  skills: string[];
  avatarUrl: string | null;
  interests: Interest[];
  isVerified: boolean;
  allowConnectionRequests: boolean;
  allowDirectMessages: boolean;
  connection: ConnectionStateView;
}

export interface PersonCommunity {
  id: string;
  name: string;
  slug: string;
  avatarUrl: string | null;
  memberCount: number;
}

export interface PersonProfile extends PersonSummary {
  profileVisibility: ProfileVisibility;
  joinedAt: string;
  communities: PersonCommunity[];
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PeoplePage {
  items: PersonSummary[];
  pagination: Pagination;
}

export interface DiscoverySections {
  recentlyJoined: PersonSummary[];
  verified: PersonSummary[];
  recentlyActive: PersonSummary[];
  similarInterests: PersonSummary[];
  sharedCommunities: PersonSummary[];
  nearMe: PersonSummary[];
  nearMeAvailable: boolean;
}

export interface FilterValue {
  value: string;
  label: string;
  count: number;
}

export interface CityFilterValue extends FilterValue {
  country: string | null;
}

export type PeopleSort = 'recent' | 'name' | 'active';
export type InterestMatch = 'any' | 'all';

export interface PeopleFilters {
  q?: string;
  country?: string;
  city?: string;
  profession?: string;
  interests?: string[];
  languages?: string[];
  verified?: 'true' | 'false';
  community?: string;
  nearMe?: 'true';
  match?: InterestMatch;
  sort?: PeopleSort;
  page?: number;
}

export const PEOPLE_PAGE_SIZE = 12;
