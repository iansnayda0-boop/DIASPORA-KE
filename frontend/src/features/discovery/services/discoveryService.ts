import { apiRequest } from '../../../services/api';
import type { Interest } from '../../../types';
import {
  PEOPLE_PAGE_SIZE,
  type CityFilterValue,
  type DiscoverySections,
  type FilterValue,
  type PeopleFilters,
  type PeoplePage,
  type PersonProfile,
} from '../types';

/** Builds the query string from the filter state. Only set values are sent. */
export function peopleQuery(filters: PeopleFilters, limit = PEOPLE_PAGE_SIZE): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.country) params.set('country', filters.country);
  if (filters.city) params.set('city', filters.city);
  if (filters.profession) params.set('profession', filters.profession);
  if (filters.interests && filters.interests.length > 0) {
    params.set('interests', filters.interests.join(','));
    params.set('match', filters.match ?? 'any');
  }
  if (filters.languages && filters.languages.length > 0) {
    params.set('languages', filters.languages.join(','));
  }
  if (filters.verified) params.set('verified', filters.verified);
  if (filters.community) params.set('community', filters.community);
  if (filters.nearMe === 'true') params.set('nearMe', 'true');
  if (filters.sort) params.set('sort', filters.sort);
  params.set('page', String(filters.page ?? 1));
  params.set('limit', String(limit));
  return params.toString();
}

export function searchPeople(
  filters: PeopleFilters,
  signal?: AbortSignal,
): Promise<PeoplePage> {
  return apiRequest<PeoplePage>(`/discovery/people?${peopleQuery(filters)}`, {
    auth: true,
    signal,
  });
}

export function getDiscoverySections(signal?: AbortSignal): Promise<DiscoverySections> {
  return apiRequest<DiscoverySections>('/discovery/sections', { auth: true, signal });
}

export function getPersonProfile(
  userId: string,
  signal?: AbortSignal,
): Promise<PersonProfile> {
  return apiRequest<PersonProfile>(`/discovery/people/${userId}`, { auth: true, signal });
}

export function listCountries(signal?: AbortSignal): Promise<FilterValue[]> {
  return apiRequest<FilterValue[]>('/discovery/countries', { auth: true, signal });
}

export function listCities(country?: string, signal?: AbortSignal): Promise<CityFilterValue[]> {
  const query = country ? `?country=${encodeURIComponent(country)}` : '';
  return apiRequest<CityFilterValue[]>(`/discovery/cities${query}`, { auth: true, signal });
}

export function listInterestCatalogue(signal?: AbortSignal): Promise<Interest[]> {
  return apiRequest<Interest[]>('/discovery/interests', { auth: true, signal });
}

export function listLanguages(signal?: AbortSignal): Promise<string[]> {
  return apiRequest<string[]>('/discovery/languages', { auth: true, signal });
}
