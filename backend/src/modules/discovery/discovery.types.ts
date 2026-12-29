import type { ProfileVisibility } from '../../types/auth.js';

export interface Interest {
  id: string;
  slug: string;
  name: string;
}

/** A row of public.profiles as PostgREST returns it for discovery. */
export interface PersonRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  country_of_residence: string | null;
  city_of_residence: string | null;
  occupation: string | null;
  bio: string | null;
  languages: string[] | null;
  skills: string[] | null;
  avatar_path: string | null;
  profile_visibility: ProfileVisibility;
  discoverable: boolean;
  show_country: boolean;
  show_city: boolean;
  show_interests: boolean;
  show_professional_info: boolean;
  show_activity_status: boolean;
  allow_connection_requests: boolean;
  allow_direct_messages: boolean;
  location_discovery: boolean;
  last_active_at: string | null;
  created_at: string;
}

export type ConnectionState =
  | 'NOT_CONNECTED'
  | 'REQUEST_SENT'
  | 'REQUEST_RECEIVED'
  | 'CONNECTED';

export interface ConnectionStateView {
  status: ConnectionState;
  requestId: string | null;
  direction: 'INCOMING' | 'OUTGOING' | null;
}

/** What a card on the Discover People page shows. */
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

/** Raw row from public.list_public_community_memberships(). */
export interface PersonCommunityRow {
  id: string;
  name: string;
  slug: string;
  avatar_path: string | null;
  member_count: number;
}

/** The public profile page. */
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

export interface Paginated<T> {
  items: T[];
  pagination: Pagination;
}

export interface FilterValue {
  value: string;
  label: string;
  count: number;
}

export interface CityFilterValue extends FilterValue {
  country: string | null;
}

export interface SearchPeopleOptions {
  term?: string;
  candidateUserIds?: string[];
  excludeUserIds?: string[];
  country?: string;
  city?: string;
  profession?: string;
  languages?: string[];
  nearMe?: boolean;
  sort: 'recent' | 'name' | 'active';
  page: number;
  limit: number;
  /** The viewer is not shown in their own discovery results. */
  excludeUserId?: string;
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

export const PERSON_COLUMNS =
  'user_id, full_name, username, country_of_residence, city_of_residence, occupation, bio, languages, skills, avatar_path, profile_visibility, discoverable, show_country, show_city, show_interests, show_professional_info, show_activity_status, allow_connection_requests, allow_direct_messages, location_discovery, last_active_at, created_at';
