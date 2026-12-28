import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import {
  COMMUNITY_COLUMNS,
  MEMBERSHIP_COLUMNS,
  type Category,
  type CommunityCityFilterValue,
  type CommunityAudience,
  type CommunityFilterValue,
  type CommunityRow,
  type CommunitySubcategory,
  type CommunityTag,
  type CommunityJoinPolicy,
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

function mapSearchRow(row: any): CommunityRow {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    country: row.country,
    city: row.city,
    country_code: row.country_code,
    category: row.category,
    visibility: row.visibility,
    join_policy: row.join_policy,
    avatar_path: row.avatar_path,
    cover_path: row.cover_path,
    created_by: row.created_by,
    member_count: Number(row.member_count),
    audience_description: row.audience_description,
    guidelines: row.guidelines,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listCommunities(
  client: SupabaseClient,
  options: ListCommunitiesOptions,
): Promise<{ rows: CommunityRow[]; total: number }> {
  const data = await callRpc<any[]>(
    client,
    'search_communities',
    {
      p_term: options.term ?? null,
      p_category: options.category ?? null,
      p_subcategory: options.subcategory ?? null,
      p_country: options.country ?? null,
      p_country_code: options.countryCode ?? null,
      p_city: options.city ?? null,
      p_audience: options.audience ?? null,
      p_tag: options.tag ?? null,
      p_visibility: options.visibility ?? 'PUBLIC',
      p_join_policy: options.joinPolicy ?? null,
      p_sort: options.sort,
      p_global: options.global ?? null,
      p_offset: (options.page - 1) * options.limit,
      p_limit: options.limit,
    },
    'The community list could not be loaded',
  );

  const rows = (data ?? []) as any[];
  const total = rows.length === 0 ? 0 : Number(rows[0].total_count ?? 0);
  return { rows: rows.map(mapSearchRow), total };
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

export async function readCategories(
  client: SupabaseClient,
  activeOnly = false,
): Promise<Category[]> {
  let query = client
    .from('community_categories')
    .select('slug, name, description, icon, sort_order, is_active')
    .order('sort_order');
  if (activeOnly) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throw communityError(error, 'The categories could not be loaded');
  return (data ?? []).map((row: any) => ({
    slug: row.slug,
    name: row.name,
    description: row.description ?? '',
    icon: row.icon ?? 'folder',
    displayOrder: Number(row.sort_order),
    isActive: Boolean(row.is_active),
  }));
}

export async function readSubcategories(
  client: SupabaseClient,
  activeOnly = false,
): Promise<CommunitySubcategory[]> {
  let query = client
    .from('community_subcategories')
    .select('id, category_id, name, slug, description, sort_order, is_active')
    .order('sort_order');
  if (activeOnly) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throw communityError(error, 'The subcategories could not be loaded');
  return (data ?? []).map((row: any) => ({
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    sortOrder: Number(row.sort_order),
    isActive: Boolean(row.is_active),
  }));
}

export async function readAudiences(
  client: SupabaseClient,
  activeOnly = false,
): Promise<CommunityAudience[]> {
  let query = client
    .from('community_audiences')
    .select('id, slug, label, sort_order, is_active')
    .order('sort_order');
  if (activeOnly) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throw communityError(error, 'The audiences could not be loaded');
  return (data ?? []).map((row: any) => ({
    id: row.id,
    slug: row.slug,
    label: row.label,
    sortOrder: Number(row.sort_order),
    isActive: Boolean(row.is_active),
  }));
}

export async function readCommunityTaxonomy(
  client: SupabaseClient,
  communityIds: string[],
): Promise<{
  subcategories: Map<string, CommunitySubcategory[]>;
  audiences: Map<string, CommunityAudience[]>;
  tags: Map<string, CommunityTag[]>;
}> {
  const subcategories = new Map<string, CommunitySubcategory[]>();
  const audiences = new Map<string, CommunityAudience[]>();
  const tags = new Map<string, CommunityTag[]>();
  if (communityIds.length === 0) return { subcategories, audiences, tags };

  const [subLinks, audLinks, tagLinks] = await Promise.all([
    client
      .from('community_subcategory_links')
      .select('community_id, subcategory_id')
      .in('community_id', communityIds),
    client
      .from('community_audience_links')
      .select('community_id, audience_id')
      .in('community_id', communityIds),
    client
      .from('community_tag_links')
      .select('community_id, tag_id')
      .in('community_id', communityIds),
  ]);

  if (subLinks.error) throw communityError(subLinks.error, 'The community list could not be loaded');
  if (audLinks.error) throw communityError(audLinks.error, 'The community list could not be loaded');
  if (tagLinks.error) throw communityError(tagLinks.error, 'The community list could not be loaded');

  const subcategoryIds = [...new Set((subLinks.data ?? []).map((row: any) => row.subcategory_id))];
  const audienceIds = [...new Set((audLinks.data ?? []).map((row: any) => row.audience_id))];
  const tagIds = [...new Set((tagLinks.data ?? []).map((row: any) => row.tag_id))];

  const [subcategoryRows, audienceRows, tagRows] = await Promise.all([
    subcategoryIds.length
      ? client
          .from('community_subcategories')
          .select('id, category_id, name, slug, description, sort_order, is_active')
          .in('id', subcategoryIds)
      : Promise.resolve({ data: [], error: null }),
    audienceIds.length
      ? client
          .from('community_audiences')
          .select('id, slug, label, sort_order, is_active')
          .in('id', audienceIds)
      : Promise.resolve({ data: [], error: null }),
    tagIds.length
      ? client.from('community_tags').select('id, slug, name').in('id', tagIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (subcategoryRows.error) throw communityError(subcategoryRows.error, 'The community list could not be loaded');
  if (audienceRows.error) throw communityError(audienceRows.error, 'The community list could not be loaded');
  if (tagRows.error) throw communityError(tagRows.error, 'The community list could not be loaded');

  const subcategoryById = new Map(
    (subcategoryRows.data ?? []).map((row: any) => [
      row.id,
      {
        id: row.id,
        categoryId: row.category_id,
        name: row.name,
        slug: row.slug,
        description: row.description ?? '',
        sortOrder: Number(row.sort_order),
        isActive: Boolean(row.is_active),
      } satisfies CommunitySubcategory,
    ]),
  );
  const audienceById = new Map(
    (audienceRows.data ?? []).map((row: any) => [
      row.id,
      {
        id: row.id,
        slug: row.slug,
        label: row.label,
        sortOrder: Number(row.sort_order),
        isActive: Boolean(row.is_active),
      } satisfies CommunityAudience,
    ]),
  );
  const tagById = new Map(
    (tagRows.data ?? []).map((row: any) => [
      row.id,
      { id: row.id, slug: row.slug, name: row.name } satisfies CommunityTag,
    ]),
  );

  for (const row of subLinks.data ?? []) {
    const item = subcategoryById.get(row.subcategory_id);
    if (!item) continue;
    const list = subcategories.get(row.community_id) ?? [];
    list.push(item);
    subcategories.set(row.community_id, list);
  }
  for (const row of audLinks.data ?? []) {
    const item = audienceById.get(row.audience_id);
    if (!item) continue;
    const list = audiences.get(row.community_id) ?? [];
    list.push(item);
    audiences.set(row.community_id, list);
  }
  for (const row of tagLinks.data ?? []) {
    const item = tagById.get(row.tag_id);
    if (!item) continue;
    const list = tags.get(row.community_id) ?? [];
    list.push(item);
    tags.set(row.community_id, list);
  }

  return { subcategories, audiences, tags };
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
  const data = await callRpc<{ country: string; country_code: string | null; community_count: number | string }[]>(
    client,
    'list_community_countries',
    {},
    'The country list could not be loaded',
  );
  return (data ?? []).map((row) => ({
    value: row.country,
    label: row.country,
    count: Number(row.community_count),
    countryCode: row.country_code,
  }));
}

export async function listCities(
  client: SupabaseClient,
  country?: string,
): Promise<CommunityCityFilterValue[]> {
  const data = await callRpc<{ city: string; country: string | null; country_code: string | null; community_count: number | string }[]>(
    client,
    'list_community_cities',
    { p_country: country ?? null },
    'The city list could not be loaded',
  );
  return (data ?? []).map((row) => ({
    value: row.city,
    label: row.city,
    country: row.country,
    countryCode: row.country_code,
    count: Number(row.community_count),
  }));
}

// ------------------------------------------------------------- mutations

export async function createCommunity(
  client: SupabaseClient,
  input: {
    name: string;
    description: string;
    country?: string | null;
    countryCode?: string | null;
    city?: string | null;
    category: string;
    visibility: CommunityVisibility;
    joinPolicy: CommunityJoinPolicy;
    audienceDescription?: string | null;
    guidelines?: string | null;
    subcategoryIds?: string[];
    audienceIds?: string[];
    tags?: string[];
  },
): Promise<CommunityRow> {
  return callRpc<CommunityRow>(
    client,
    'create_community_categorized',
    {
      p_name: input.name,
      p_description: input.description,
      p_country: input.country ?? null,
      p_country_code: input.countryCode ?? null,
      p_city: input.city ?? null,
      p_category: input.category,
      p_visibility: input.visibility,
      p_join_policy: input.joinPolicy,
      p_audience_description: input.audienceDescription ?? null,
      p_guidelines: input.guidelines ?? null,
      p_subcategory_ids: input.subcategoryIds ?? [],
      p_audience_ids: input.audienceIds ?? [],
      p_tags: input.tags ?? [],
    },
    'The community could not be created',
  );
}

export async function updateCommunityTaxonomy(
  client: SupabaseClient,
  communityId: string,
  input: {
    category?: string;
    subcategoryIds?: string[] | null;
    audienceIds?: string[] | null;
    tags?: string[] | null;
  },
): Promise<void> {
  await callRpc<null>(
    client,
    'update_community_taxonomy',
    {
      p_community: communityId,
      p_category: input.category ?? null,
      p_subcategory_ids: input.subcategoryIds ?? null,
      p_audience_ids: input.audienceIds ?? null,
      p_tags: input.tags ?? null,
    },
    'The community could not be updated',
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

// ----------------------------------------------------- invitation helpers

export async function readInvitationStatus(
  client: SupabaseClient,
  communityId: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await client
    .from('community_invitations')
    .select('id')
    .eq('community_id', communityId)
    .eq('invited_user_id', userId)
    .eq('status', 'PENDING')
    .maybeSingle();

  if (error) throw communityError(error, 'The invitation could not be loaded');
  return Boolean(data);
}

export async function inviteCommunityMember(
  client: SupabaseClient,
  communityId: string,
  username: string,
): Promise<{ invitationId: string; userId: string; username: string | null; status: string }> {
  const data = await callRpc<any>(
    client,
    'invite_community_member',
    { p_community: communityId, p_username: username },
    'The invitation could not be sent',
  );
  return {
    invitationId: data.invitationId ?? data.invitation_id,
    userId: data.userId ?? data.user_id,
    username: data.username ?? null,
    status: data.status,
  };
}

export async function acceptCommunityInvitation(
  client: SupabaseClient,
  communityId: string,
): Promise<MembershipRow> {
  return callRpc<MembershipRow>(
    client,
    'accept_community_invitation',
    { p_community: communityId },
    'The invitation could not be accepted',
  );
}

export async function declineCommunityInvitation(
  client: SupabaseClient,
  communityId: string,
): Promise<void> {
  await callRpc<null>(
    client,
    'decline_community_invitation',
    { p_community: communityId },
    'The invitation could not be declined',
  );
}

export async function listCommunityInvitations(
  client: SupabaseClient,
  communityId: string,
): Promise<
  {
    id: string;
    userId: string;
    username: string | null;
    fullName: string | null;
    avatarPath: string | null;
    status: string;
    createdAt: string;
    respondedAt: string | null;
  }[]
> {
  const data = await callRpc<any[]>(
    client,
    'list_community_invitations',
    { p_community: communityId },
    'The invitations could not be loaded',
  );
  return (data ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id ?? row.userId,
    username: row.username ?? null,
    fullName: row.full_name ?? row.fullName ?? null,
    avatarPath: row.avatar_path ?? row.avatarPath ?? null,
    status: row.status,
    createdAt: row.created_at ?? row.createdAt,
    respondedAt: row.responded_at ?? row.respondedAt ?? null,
  }));
}

export async function relatedCommunities(
  client: SupabaseClient,
  communityId: string,
  limit = 6,
): Promise<CommunityRow[]> {
  const data = await callRpc<any[]>(
    client,
    'related_communities',
    { p_community: communityId, p_limit: limit },
    'Related communities could not be loaded',
  );
  return (data ?? []).map(mapSearchRow);
}

export async function recommendedCommunities(
  client: SupabaseClient,
  limit = 6,
): Promise<CommunityRow[]> {
  const data = await callRpc<any[]>(
    client,
    'recommended_communities',
    { p_limit: limit },
    'Recommended communities could not be loaded',
  );
  return (data ?? []).map(mapSearchRow);
}
