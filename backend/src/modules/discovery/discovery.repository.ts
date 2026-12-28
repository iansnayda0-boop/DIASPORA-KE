import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import {
  PERSON_COLUMNS,
  type CityFilterValue,
  type FilterValue,
  type Interest,
  type PersonCommunityRow,
  type PersonRow,
  type SearchPeopleOptions,
} from './discovery.types.js';

const NOT_READY = 'The profile tables are not set up on the server yet';

/** PostgREST caps one response at 1000 rows by default. */
const INTEREST_MATCH_WINDOW = 1000;

function dbError(error: { code?: string; message?: string } | null): AppError {
  return mapPhaseError(
    error,
    NOT_READY,
    new AppError(500, 'DISCOVERY_STORE_ERROR', 'The member list could not be loaded'),
  );
}

/**
 * Turns slugs from the query string into real interest ids. An unknown slug is
 * a bad request, not an empty result, so the user gets a clear message.
 */
export async function resolveInterestIds(
  client: SupabaseClient,
  slugs: string[],
): Promise<string[]> {
  if (slugs.length === 0) return [];

  const { data, error } = await client.from('interests').select('id, slug').in('slug', slugs);
  if (error) throw dbError(error);

  const found = (data ?? []) as { id: string; slug: string }[];
  if (found.length !== slugs.length) {
    const known = new Set(found.map((row) => row.slug));
    const missing = slugs.filter((slug) => !known.has(slug));
    throw AppError.badRequest(
      'INVALID_INTEREST',
      `These interests do not exist: ${missing.join(', ')}`,
    );
  }
  return found.map((row) => row.id);
}

/**
 * Members who have at least one (or all) of the selected interests.
 *
 * The list is bounded by INTEREST_MATCH_WINDOW. That limit is documented in
 * docs/discovery/SEARCH_AND_FILTERS.md: with more matching members than the
 * window, the filter is approximate. The project size is far below it.
 */
export async function matchingUserIds(
  client: SupabaseClient,
  interestIds: string[],
  match: 'any' | 'all',
): Promise<string[]> {
  if (interestIds.length === 0) return [];

  const { data, error } = await client
    .from('user_interests')
    .select('user_id, interest_id')
    .in('interest_id', interestIds)
    .limit(INTEREST_MATCH_WINDOW);

  if (error) throw dbError(error);

  const rows = (data ?? []) as { user_id: string; interest_id: string }[];
  const perUser = new Map<string, Set<string>>();
  for (const row of rows) {
    const set = perUser.get(row.user_id) ?? new Set<string>();
    set.add(row.interest_id);
    perUser.set(row.user_id, set);
  }

  const wanted = new Set(interestIds);
  const result: string[] = [];
  for (const [userId, set] of perUser) {
    const matches = match === 'all' ? [...wanted].every((id) => set.has(id)) : set.size > 0;
    if (matches) result.push(userId);
  }
  return result;
}

export interface PeoplePage {
  rows: PersonRow[];
  total: number;
}

/**
 * User ids hidden by a block in either direction. Phase 6 owns the blocks
 * table; before the migration exists the call fails softly and discovery
 * simply shows the usual list.
 */
async function blockedUserIds(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.rpc('blocked_user_ids');
  if (error || !Array.isArray(data)) return [];
  return (data as string[]).filter((id) => typeof id === 'string');
}

/**
 * Server-side search. RLS already hides private profiles; the explicit
 * discoverable and visibility conditions keep the query honest even if a
 * policy changes, and they match the partial index from migration 0002.
 */
export async function searchPeople(
  client: SupabaseClient,
  options: SearchPeopleOptions,
  candidateUserIds?: string[],
): Promise<PeoplePage> {
  let query = client
    .from('profiles')
    .select(PERSON_COLUMNS, { count: 'exact' })
    .eq('discoverable', true)
    .neq('profile_visibility', 'PRIVATE');

  if (options.excludeUserId) query = query.neq('user_id', options.excludeUserId);
  if (options.country) query = query.eq('country_of_residence', options.country);
  if (options.city) query = query.eq('city_of_residence', options.city);

  const blocked = await blockedUserIds(client);
  if (blocked.length > 0) {
    query = query.not('user_id', 'in', `(${blocked.join(',')})`);
  }

  if (options.term) {
    const like = `%${options.term}%`;
    query = query.or(
      [
        `full_name.ilike.${like}`,
        `username.ilike.${like}`,
        `occupation.ilike.${like}`,
        `bio.ilike.${like}`,
        `city_of_residence.ilike.${like}`,
        `country_of_residence.ilike.${like}`,
      ].join(','),
    );
  }

  if (candidateUserIds !== undefined) {
    if (candidateUserIds.length === 0) return { rows: [], total: 0 };
    query = query.in('user_id', candidateUserIds);
  }

  const from = (options.page - 1) * options.limit;
  const to = from + options.limit - 1;

  query =
    options.sort === 'name'
      ? query.order('full_name', { ascending: true, nullsFirst: false }).order('user_id')
      : query.order('created_at', { ascending: false }).order('user_id');

  const { data, error, count } = await query.range(from, to);
  if (error) throw dbError(error);

  return { rows: (data ?? []) as PersonRow[], total: count ?? 0 };
}

export async function findPersonRow(
  client: SupabaseClient,
  userId: string,
  viewerId?: string,
): Promise<PersonRow | null> {
  if (viewerId) {
    const { data: hidden } = await client.rpc('hidden_pair', {
      p_user_a: viewerId,
      p_user_b: userId,
    });
    if (hidden === true) return null;
  }

  const { data, error } = await client
    .from('profiles')
    .select(PERSON_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw dbError(error);
  return (data as PersonRow | null) ?? null;
}

/** Interests for many members, in two queries, never one query per member. */
export async function readInterestsForUsers(
  client: SupabaseClient,
  userIds: string[],
): Promise<Map<string, Interest[]>> {
  const byUser = new Map<string, Interest[]>();
  if (userIds.length === 0) return byUser;

  const links = await client
    .from('user_interests')
    .select('user_id, interest_id')
    .in('user_id', userIds);
  if (links.error) throw dbError(links.error);

  const rows = (links.data ?? []) as { user_id: string; interest_id: string }[];
  if (rows.length === 0) return byUser;

  const interestIds = [...new Set(rows.map((row) => row.interest_id))];
  const catalogue = await client.from('interests').select('id, slug, name').in('id', interestIds);
  if (catalogue.error) throw dbError(catalogue.error);

  const byId = new Map(
    ((catalogue.data ?? []) as Interest[]).map((interest) => [interest.id, interest]),
  );

  for (const row of rows) {
    const interest = byId.get(row.interest_id);
    if (!interest) continue;
    const list = byUser.get(row.user_id) ?? [];
    list.push(interest);
    byUser.set(row.user_id, list);
  }

  for (const list of byUser.values()) {
    list.sort((left, right) => left.name.localeCompare(right.name));
  }
  return byUser;
}

export async function listInterestCatalogue(
  client: SupabaseClient,
  term?: string,
): Promise<Interest[]> {
  let query = client.from('interests').select('id, slug, name').order('name');
  if (term) query = query.ilike('name', `%${term}%`);

  const { data, error } = await query;
  if (error) throw dbError(error);
  return (data ?? []) as Interest[];
}

export async function listCountries(client: SupabaseClient): Promise<FilterValue[]> {
  const { data, error } = await client.rpc('list_profile_countries');
  if (error) throw dbError(error);

  return ((data ?? []) as { country: string; member_count: number | string }[]).map((row) => ({
    value: row.country,
    label: row.country,
    count: Number(row.member_count),
  }));
}

export async function listCities(
  client: SupabaseClient,
  country?: string,
): Promise<CityFilterValue[]> {
  const { data, error } = await client.rpc('list_profile_cities', {
    p_country: country ?? null,
  });
  if (error) throw dbError(error);

  return (
    (data ?? []) as { city: string; country: string | null; member_count: number | string }[]
  ).map((row) => ({
    value: row.city,
    label: row.city,
    country: row.country,
    count: Number(row.member_count),
  }));
}

export async function listPublicCommunitiesOf(
  client: SupabaseClient,
  userId: string,
): Promise<PersonCommunityRow[]> {
  const { data, error } = await client.rpc('list_public_community_memberships', {
    p_user: userId,
  });
  if (error) throw dbError(error);

  return ((data ?? []) as PersonCommunityRow[]).map((row) => ({
    ...row,
    member_count: Number(row.member_count),
  }));
}
