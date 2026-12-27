import type { Interest, ProfileVisibility } from '../../types';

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

export interface FilterValue {
  value: string;
  label: string;
  count: number;
}

export interface CityFilterValue extends FilterValue {
  country: string | null;
}

export type PeopleSort = 'recent' | 'name';
export type InterestMatch = 'any' | 'all';

export interface PeopleFilters {
  q?: string;
  country?: string;
  city?: string;
  interests?: string[];
  match?: InterestMatch;
  sort?: PeopleSort;
  page?: number;
}

export const PEOPLE_PAGE_SIZE = 12;
