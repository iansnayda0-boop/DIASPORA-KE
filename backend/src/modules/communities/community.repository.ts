import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import {
  COMMUNITY_COLUMNS,
  MEMBERSHIP_COLUMNS,
  type Category,
  type CommunityCityFilterValue,
  type CommunityFilterValue,
  type CommunityRow,
  type CommunityVisibility,
  type ListCommunitiesOptions,
  type MemberRow,
  type MembershipRow,
  type MembershipRole,
  type MembershipStatus,
} from './community.types.js';

const NOT_READY = 'The community tables are not set up on the server yet';

export function communityError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The community request could not be completed',
): AppError {
  return mapPhaseError(
    error,
    NOT_READY,
    new AppError(500, 'COMMUNITY_STORE_ERROR', fallbackMessage),
  );
}

/** Wraps one RPC call so every function error is mapped in one place. */
async function callRpc<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw communityError(error, fallbackMessage);
  return data as T;
}

// ------------------------------------------------------------------ reads

export async function listCommunities(
  client: SupabaseClient,
  options: ListCommunitiesOptions,
): Promise<{ rows: CommunityRow[]; total: number }> {
  let query = client.from('communities').select(COMMUNITY_COLUMNS, { count: 'exact' });

  // Browse never widens to private communities the caller is not in. A PRIVATE
  // filter narrows to the caller's own private communities, and ALL means
  // "public plus my own". See docs/communities/COMMUNITY_PRIVACY.md.
  const memberIds = options.membershipCommunityIds ?? [];
  if (options.visibility === 'ALL') {
    query = memberIds.length
      ? query.or(['visibility.eq.PUBLIC', `id.in.(${memberIds.join(',')})`].join(','))
      : query.eq('visibility', 'PUBLIC');
  } else if (options.visibility === 'PRIVATE') {
    if (memberIds.length === 0) return { rows: [], total: 0 };
    query = query.eq('visibility', 'PRIVATE').in('id', memberIds);
  } else {
    query = query.eq('visibility', options.visibility);
  }
  if (options.country) query = query.eq('country', options.country);
  if (options.city) query = query.eq('city', options.city);
  if (options.category) query = query.eq('category', options.category);
  if (options.joinPolicy) query = query.eq('join_policy', options.joinPolicy);

  if (options.term) {
    const like = `%${options.term}%`;
    query = query.or(
      [
        `name.ilike.${like}`,
        `description.ilike.${like}`,
        `country.ilike.${like}`,
        `city.ilike.${like}`,
      ].join(','),
    );
  }

  const from = (options.page - 1) * options.limit;
  query =
    options.sort === 'name'
      ? query.order('name', { ascending: true })
      : options.sort === 'popular'
        ? query.order('member_count', { ascending: false }).order('name', { ascending: true })
        : query.order('created_at', { ascending: false });

  const { data, error, count } = await query.range(from, from + options.limit - 1);
  if (error) throw communityError(error, 'The community list could not be loaded');

  return { rows: (data ?? []) as CommunityRow[], total: count ?? 0 };
}

export async function readCommunity(
  client: SupabaseClient,
  communityId: string,
): Promise<CommunityRow | null> {
  const { data, error } = await client
    .from('communities')
    .select(COMMUNITY_COLUMNS)
    .eq('id', communityId)
    .maybeSingle();

  if (error) throw communityError(error, 'The community could not be loaded');
  return (data as CommunityRow | null) ?? null;
}

export async function readCommunitiesByIds(
  client: SupabaseClient,
  ids: string[],
): Promise<CommunityRow[]> {
  if (ids.length === 0) return [];
  const { data, error } = await client.from('communities').select(COMMUNITY_COLUMNS).in('id', ids);
  if (error) throw communityError(error, 'The community list could not be loaded');
  return (data ?? []) as CommunityRow[];
}

export async function readMembership(
  client: SupabaseClient,
  communityId: string,
  userId: string,
): Promise<MembershipRow | null> {
  const { data, error } = await client
    .from('community_memberships')
    .select(MEMBERSHIP_COLUMNS)
    .eq('community_id', communityId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw communityError(error, 'The membership could not be loaded');
  return (data as MembershipRow | null) ?? null;
}

export async function listMyMemberships(
  client: SupabaseClient,
  userId: string,
): Promise<MembershipRow[]> {
  const { data, error } = await client
    .from('community_memberships')
    .select(MEMBERSHIP_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw communityError(error, 'Your communities could not be loaded');
  return (data ?? []) as MembershipRow[];
}

export async function readMyMembershipsFor(
  client: SupabaseClient,
  userId: string,
  communityIds: string[],
): Promise<MembershipRow[]> {
  if (communityIds.length === 0) return [];
  const { data, error } = await client
    .from('community_memberships')
    .select(MEMBERSHIP_COLUMNS)
    .eq('user_id', userId)
    .in('community_id', communityIds);

  if (error) throw communityError(error, 'Your membership could not be loaded');
  return (data ?? []) as MembershipRow[];
}

export async function readCategories(client: SupabaseClient): Promise<Category[]> {
  const { data, error } = await client
    .from('community_categories')
    .select('slug, name')
    .order('sort_order');
  if (error) throw communityError(error, 'The categories could not be loaded');
  return (data ?? []) as Category[];
}

export async function listMembers(
  client: SupabaseClient,
  communityId: string,
  status: MembershipStatus,
  term: string | undefined,
  page: number,
  limit: number,
): Promise<MemberRow[]> {
  const data = await callRpc<MemberRow[]>(
    client,
    'list_community_members',
    {
      p_community: communityId,
      p_status: status,
      p_search: term ?? null,
      p_limit: limit,
      p_offset: (page - 1) * limit,
    },
    'The member list could not be loaded',
  );
  return data ?? [];
}

export async function membershipCounts(
  client: SupabaseClient,
  communityId: string,
): Promise<{ approved: number; pending: number } | null> {
  const data = await callRpc<{ approved: number | string; pending: number | string }[]>(
    client,
    'community_membership_counts',
    { p_community: communityId },
    'The membership counts could not be loaded',
  );
  const row = Array.isArray(data) ? data[0] : undefined;
  if (!row) return null;
  return { approved: Number(row.approved), pending: Number(row.pending) };
}

export async function listCountries(client: SupabaseClient): Promise<CommunityFilterValue[]> {
  const data = await callRpc<{ country: string; community_count: number | string }[]>(
    client,
    'list_community_countries',
    {},
    'The country list could not be loaded',
  );
  return (data ?? []).map((row) => ({
    value: row.country,
    label: row.country,
    count: Number(row.community_count),
  }));
}

export async function listCities(
  client: SupabaseClient,
  country?: string,
): Promise<CommunityCityFilterValue[]> {
  const data = await callRpc<{ city: string; country: string | null; community_count: number | string }[]>(
    client,
    'list_community_cities',
    { p_country: country ?? null },
    'The city list could not be loaded',
  );
  return (data ?? []).map((row) => ({
    value: row.city,
    label: row.city,
    country: row.country,
    count: Number(row.community_count),
  }));
}

// ------------------------------------------------------------- mutations

export async function createCommunity(
  client: SupabaseClient,
  input: {
    name: string;
    description: string;
    country: string;
    city: string;
    category: string;
    visibility: CommunityVisibility;
    joinPolicy: 'OPEN' | 'APPROVAL';
  },
): Promise<CommunityRow> {
  return callRpc<CommunityRow>(
    client,
    'create_community',
    {
      p_name: input.name,
      p_description: input.description,
      p_country: input.country,
      p_city: input.city,
      p_category: input.category,
      p_visibility: input.visibility,
      p_join_policy: input.joinPolicy,
    },
    'The community could not be created',
  );
}

export async function updateCommunity(
  client: SupabaseClient,
  communityId: string,
  patch: Record<string, unknown>,
): Promise<CommunityRow | null> {
  const { data, error } = await client
    .from('communities')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', communityId)
    .select(COMMUNITY_COLUMNS)
    .maybeSingle();

  if (error) throw communityError(error, 'The community could not be updated');
  return (data as CommunityRow | null) ?? null;
}

export async function joinCommunity(
  client: SupabaseClient,
  communityId: string,
): Promise<MembershipRow> {
  return callRpc<MembershipRow>(
    client,
    'join_community',
    { p_community: communityId },
    'You could not join this community',
  );
}

export async function cancelRequest(client: SupabaseClient, communityId: string): Promise<void> {
  await callRpc<null>(
    client,
    'cancel_membership_request',
    { p_community: communityId },
    'The request could not be cancelled',
  );
}

export async function leaveCommunity(
  client: SupabaseClient,
  communityId: string,
): Promise<MembershipRow> {
  return callRpc<MembershipRow>(
    client,
    'leave_community',
    { p_community: communityId },
    'You could not leave this community',
  );
}

export async function reviewMembership(
  client: SupabaseClient,
  communityId: string,
  membershipId: string,
  decision: 'APPROVED' | 'REJECTED',
): Promise<MembershipRow> {
  return callRpc<MembershipRow>(
    client,
    'review_membership',
    { p_community: communityId, p_membership: membershipId, p_decision: decision },
    'The request could not be reviewed',
  );
}

export async function setMemberRole(
  client: SupabaseClient,
  communityId: string,
  membershipId: string,
  role: MembershipRole,
): Promise<MembershipRow> {
  return callRpc<MembershipRow>(
    client,
    'set_member_role',
    { p_community: communityId, p_membership: membershipId, p_role: role },
    'The role could not be changed',
  );
}

export async function removeMember(
  client: SupabaseClient,
  communityId: string,
  membershipId: string,
): Promise<MembershipRow> {
  return callRpc<MembershipRow>(
    client,
    'remove_community_member',
    { p_community: communityId, p_membership: membershipId },
    'The member could not be removed',
  );
}

export async function transferOwnership(
  client: SupabaseClient,
  communityId: string,
  newOwnerUserId: string,
): Promise<void> {
  await callRpc<null>(
    client,
    'transfer_community_ownership',
    { p_community: communityId, p_new_owner: newOwnerUserId },
    'Ownership could not be transferred',
  );
}

export async function setCommunityImage(
  client: SupabaseClient,
  communityId: string,
  kind: 'avatar' | 'cover',
  path: string | null,
): Promise<CommunityRow | null> {
  const patch = kind === 'avatar' ? { avatar_path: path } : { cover_path: path };
  return updateCommunity(client, communityId, patch);
}

export async function removeStorageObject(
  client: SupabaseClient,
  bucket: string,
  path: string,
): Promise<void> {
  const { error } = await client.storage.from(bucket).remove([path]);
  if (error) {
    // The database row is already correct. A leftover object is a clean-up
    // task, so log it and keep the successful response.
    console.error('[communities] could not remove image', { bucket, message: error.message });
  }
}
