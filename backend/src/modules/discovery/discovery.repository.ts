import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import {
  PERSON_COLUMNS,
  type CityFilterValue,
  type ConnectionStateView,
  type FilterValue,
  type Interest,
  type PersonCommunityRow,
  type PersonRow,
  type SearchPeopleOptions,
} from './discovery.types.js';

const NOT_READY = 'The profile tables are not set up on the server yet';

/** PostgREST caps one response at 1000 rows by default. */
const MATCH_WINDOW = 1000;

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

/** Members who have at least one (or all) of the selected interests. */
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
    .limit(MATCH_WINDOW);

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

export async function readOwnInterestIds(client: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await client
    .from('user_interests')
    .select('interest_id')
    .eq('user_id', userId);
  if (error) throw dbError(error);
  return ((data ?? []) as { interest_id: string }[]).map((row) => row.interest_id);
}

export async function readOwnDiscoveryProfile(
  client: SupabaseClient,
  userId: string,
): Promise<{ country_of_residence: string | null; city_of_residence: string | null } | null> {
  const { data, error } = await client
    .from('profiles')
    .select('country_of_residence, city_of_residence')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw dbError(error);
  return (data as { country_of_residence: string | null; city_of_residence: string | null } | null) ?? null;
}

export async function verifiedMemberIds(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.rpc('verified_member_ids');
  if (error) throw dbError(error);
  return Array.isArray(data) ? (data as string[]) : [];
}

export async function discoveryProfileIds(client: SupabaseClient, term: string): Promise<string[]> {
  const { data, error } = await client.rpc('discovery_profile_ids', { p_term: term });
  if (error) throw dbError(error);
  return Array.isArray(data) ? (data as string[]) : [];
}

export async function discoveryProfileIdsByLanguages(
  client: SupabaseClient,
  languages: string[],
): Promise<string[]> {
  const { data, error } = await client.rpc('discovery_profile_ids_by_languages', {
    p_languages: languages,
  });
  if (error) throw dbError(error);
  return Array.isArray(data) ? (data as string[]) : [];
}

export async function communityMemberUserIds(
  client: SupabaseClient,
  communityId: string,
): Promise<string[]> {
  const { data, error } = await client.rpc('community_member_user_ids', {
    p_community: communityId,
  });
  if (error) throw dbError(error);
  return Array.isArray(data) ? (data as string[]) : [];
}

export async function sharedCommunityMembers(
  client: SupabaseClient,
): Promise<{ user_id: string; shared_communities: number; shared_interests: number }[]> {
  const { data, error } = await client.rpc('discovery_shared_community_members');
  if (error) throw dbError(error);
  return ((data ?? []) as { user_id: string; shared_communities: number | string; shared_interests: number | string }[]).map(
    (row) => ({
      user_id: row.user_id,
      shared_communities: Number(row.shared_communities),
      shared_interests: Number(row.shared_interests),
    }),
  );
}

export async function touchActivity(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('touch_my_activity');
  if (error) {
    // Discovery works even before migration 0038 has updated the activity field.
    console.error('[discovery] activity timestamp could not be updated', { code: error.code });
  }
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
 * policy changes. Candidate ids from text, interest, community, verification
 * and activity filters are intersected before pagination.
 */
export async function searchPeople(
  client: SupabaseClient,
  options: SearchPeopleOptions,
): Promise<PeoplePage> {
  let query = client
    .from('profiles')
    .select(PERSON_COLUMNS, { count: 'exact' })
    .eq('discoverable', true)
    .neq('profile_visibility', 'PRIVATE');

  if (options.excludeUserId) query = query.neq('user_id', options.excludeUserId);
  if (options.country) query = query.eq('country_of_residence', options.country);
  if (options.city) query = query.eq('city_of_residence', options.city);
  if (options.profession) query = query.ilike('occupation', `%${options.profession}%`);
  if (options.nearMe) query = query.eq('location_discovery', true);

  const blocked = await blockedUserIds(client);
  if (blocked.length > 0) {
    query = query.not('user_id', 'in', `(${blocked.join(',')})`);
  }
  if (options.excludeUserIds && options.excludeUserIds.length > 0) {
    query = query.not('user_id', 'in', `(${options.excludeUserIds.join(',')})`);
  }

  if (options.candidateUserIds !== undefined) {
    if (options.candidateUserIds.length === 0) return { rows: [], total: 0 };
    query = query.in('user_id', options.candidateUserIds);
  }

  if (options.sort === 'active') {
    query = query
      .eq('show_activity_status', true)
      .not('last_active_at', 'is', null)
      .order('last_active_at', { ascending: false, nullsFirst: false })
      .order('user_id');
  } else if (options.sort === 'name') {
    query = query.order('full_name', { ascending: true, nullsFirst: false }).order('user_id');
  } else {
    query = query.order('created_at', { ascending: false }).order('user_id');
  }

  const from = (options.page - 1) * options.limit;
  const { data, error, count } = await query.range(from, from + options.limit - 1);
  if (error) throw dbError(error);

  return { rows: (data ?? []) as unknown as PersonRow[], total: count ?? 0 };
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
  return (data as unknown as PersonRow | null) ?? null;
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

/** Active connection state with many members in one query. */
export async function readConnectionStates(
  client: SupabaseClient,
  viewerId: string,
  userIds: string[],
): Promise<Map<string, ConnectionStateView>> {
  const result = new Map<string, ConnectionStateView>();
  if (userIds.length === 0) return result;

  const wanted = new Set(userIds);
  const { data, error } = await client
    .from('connection_requests')
    .select('id, sender_id, recipient_id, status')
    .in('status', ['PENDING', 'ACCEPTED'])
    .or(`sender_id.eq.${viewerId},recipient_id.eq.${viewerId}`);
  if (error) throw dbError(error);

  for (const row of (data ?? []) as {
    id: string;
    sender_id: string;
    recipient_id: string;
    status: 'PENDING' | 'ACCEPTED';
  }[]) {
    const outgoing = row.sender_id === viewerId;
    const other = outgoing ? row.recipient_id : row.sender_id;
    if (!wanted.has(other)) continue;
    result.set(other, {
      status:
        row.status === 'ACCEPTED'
          ? 'CONNECTED'
          : outgoing
            ? 'REQUEST_SENT'
            : 'REQUEST_RECEIVED',
      requestId: row.id,
      direction: outgoing ? 'OUTGOING' : 'INCOMING',
    });
  }
  return result;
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

export async function listLanguages(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.rpc('list_profile_languages');
  if (error) throw dbError(error);
  return Array.isArray(data) ? (data as string[]) : [];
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
