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
  avatar_path: string | null;
  profile_visibility: ProfileVisibility;
  discoverable: boolean;
  created_at: string;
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
  avatarUrl: string | null;
  interests: Interest[];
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
  country?: string;
  city?: string;
  sort: 'recent' | 'name';
  page: number;
  limit: number;
  /** The viewer is not shown in their own discovery results. */
  excludeUserId?: string;
}

export const PERSON_COLUMNS =
  'user_id, full_name, username, country_of_residence, city_of_residence, occupation, bio, avatar_path, profile_visibility, discoverable, created_at';
