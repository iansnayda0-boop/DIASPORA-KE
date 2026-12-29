import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { signPaths } from '../../utils/supabaseErrors.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './community.repository.js';
import {
  triggerCommunityJoinRequested,
  triggerCommunityMemberRemoved,
  triggerCommunityOwnershipTransferred,
  triggerCommunityRequestReviewed,
  triggerCommunityUpdated,
} from '../notifications/services/notificationTriggers.service.js';
import {
  AVATAR_BUCKET,
  COVER_BUCKET,
  type Category,
  type CommunityDetails,
  type CommunityMemberView,
  type CommunityPage,
  type CommunityAudience,
  type CommunityRow,
  type CommunitySubcategory,
  type CommunitySummary,
  type CommunityTag,
  type CommunityViewer,
  type MemberPage,
  type MemberRow,
  type MembershipRow,
  type MyCommunitiesView,
  type MyCommunityGroup,
} from './community.types.js';
import type {
  CommunityImageInput,
  CommunityQuery,
  CreateCommunityInput,
  MembersQuery,
  UpdateCommunityInput,
} from './community.validation.js';

function viewerFrom(membership: MembershipRow | null): CommunityViewer {
  const isMember = membership?.status === 'APPROVED';
  const role = isMember ? membership.role : null;
  return {
    isMember,
    role,
    status: membership?.status ?? null,
    canManage: role === 'OWNER' || role === 'ORGANISER' || role === 'COMMUNITY_ADMIN' || role === 'MODERATOR',
    isOwner: role === 'OWNER',
  };
}

function categoryOf(slug: string, categories: Map<string, Category>): Category {
  return categories.get(slug) ?? { slug, name: slug };
}

async function loadCategories(client: SupabaseClient): Promise<Map<string, Category>> {
  const list = await repository.readCategories(client);
  return new Map(list.map((category) => [category.slug, category]));
}

function toSummary(
  row: CommunityRow,
  categories: Map<string, Category>,
  avatarUrl: string | null,
  coverUrl: string | null,
  membership: MembershipRow | null,
  taxonomy?: {
    subcategories: Map<string, CommunitySubcategory[]>;
    audiences: Map<string, CommunityAudience[]>;
    tags: Map<string, CommunityTag[]>;
  },
): CommunitySummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    country: row.country,
    city: row.city,
    countryCode: row.country_code,
    category: categoryOf(row.category, categories),
    visibility: row.visibility,
    joinPolicy: row.join_policy,
    avatarUrl,
    coverUrl,
    memberCount: Number(row.member_count),
    audienceDescription: row.audience_description,
    guidelines: row.guidelines,
    subcategories: taxonomy?.subcategories.get(row.id) ?? [],
    audiences: taxonomy?.audiences.get(row.id) ?? [],
    tags: taxonomy?.tags.get(row.id) ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    viewer: viewerFrom(membership),
  };
}

function toMemberView(row: MemberRow, avatarUrl: string | null): CommunityMemberView {
  return {
    membershipId: row.membership_id,
    userId: row.user_id,
    displayName: row.full_name ?? row.username ?? 'Diaspora member',
    username: row.username,
    avatarUrl,
    country: row.country,
    city: row.city,
    occupation: row.occupation,
    role: row.role,
    status: row.status,
    joinedAt: row.joined_at,
    requestedAt: row.requested_at,
  };
}

async function signCommunityImages(
  client: SupabaseClient,
  rows: CommunityRow[],
): Promise<{ avatars: Map<string, string>; covers: Map<string, string> }> {
  const [avatars, covers] = await Promise.all([
    signPaths(
      client,
      AVATAR_BUCKET,
      rows.map((row) => row.avatar_path),
    ),
    signPaths(
      client,
      COVER_BUCKET,
      rows.map((row) => row.cover_path),
    ),
  ]);
  return { avatars, covers };
}

async function requireCommunity(
  client: SupabaseClient,
  communityId: string,
): Promise<CommunityRow> {
  const row = await repository.readCommunity(client, communityId);
  if (!row) throw AppError.notFound('That community was not found');
  return row;
}

// ------------------------------------------------------------------ reads

export async function listCommunities(
  viewer: AuthenticatedUser,
  query: CommunityQuery,
): Promise<CommunityPage> {
  const client = createUserClient(viewer.accessToken);

  // A PRIVATE or ALL filter must stay inside what the caller may browse, so
  // the list is limited to their own communities when the filter is not PUBLIC.
  const ownCommunityIds =
    query.visibility === 'PUBLIC'
      ? undefined
      : (await repository.listMyMemberships(client, viewer.id))
          .filter((membership) => membership.status === 'APPROVED')
          .map((membership) => membership.community_id);

  const [page, categories] = await Promise.all([
    repository.listCommunities(client, {
      term: query.q,
      country: query.country,
      city: query.city,
      category: query.category,
      visibility: query.visibility,
      membershipCommunityIds: ownCommunityIds,
      joinPolicy: query.joinPolicy,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    }),
    loadCategories(client),
  ]);

  const ids = page.rows.map((row) => row.id);
  const [memberships, images, taxonomy] = await Promise.all([
    repository.readMyMembershipsFor(client, viewer.id, ids),
    signCommunityImages(client, page.rows),
    repository.readCommunityTaxonomy(client, ids),
  ]);
  const membershipByCommunity = new Map(memberships.map((row) => [row.community_id, row]));

  const items = page.rows.map((row) =>
    toSummary(
      row,
      categories,
      row.avatar_path ? (images.avatars.get(row.avatar_path) ?? null) : null,
      row.cover_path ? (images.covers.get(row.cover_path) ?? null) : null,
      membershipByCommunity.get(row.id) ?? null,
      taxonomy,
    ),
  );

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total: page.total,
      totalPages: page.total === 0 ? 0 : Math.ceil(page.total / query.limit),
    },
  };
}

export async function getCommunity(
  viewer: AuthenticatedUser,
  communityId: string,
): Promise<CommunityDetails> {
  const client = createUserClient(viewer.accessToken);
  const row = await requireCommunity(client, communityId);

  const [categories, membership, taxonomy] = await Promise.all([
    loadCategories(client),
    repository.readMembership(client, communityId, viewer.id),
    repository.readCommunityTaxonomy(client, [communityId]),
  ]);

  const viewerState = viewerFrom(membership);
  const hasInvitation = await repository.readInvitationStatus(client, communityId, viewer.id);
  viewerState.hasInvitation = hasInvitation;
  const memberListVisible = row.visibility === 'PUBLIC' || viewerState.isMember;

  const [images, memberRows, counts] = await Promise.all([
    signCommunityImages(client, [row]),
    memberListVisible
      ? repository.listMembers(client, communityId, 'APPROVED', undefined, 1, 50)
      : Promise.resolve<MemberRow[]>([]),
    viewerState.canManage
      ? repository.membershipCounts(client, communityId)
      : Promise.resolve(null),
  ]);

  const organiserRows = memberRows.filter((member) => member.role !== 'MEMBER');
  const organiserAvatars = await signPaths(
    client,
    'profile-avatars',
    organiserRows.map((member) => member.avatar_path),
  );

  const summary = toSummary(
    row,
    categories,
    row.avatar_path ? (images.avatars.get(row.avatar_path) ?? null) : null,
    row.cover_path ? (images.covers.get(row.cover_path) ?? null) : null,
    membership,
    taxonomy,
  );
  summary.viewer.hasInvitation = hasInvitation;

  return {
    ...summary,
    organisers: organiserRows.map((member) =>
      toMemberView(
        member,
        member.avatar_path ? (organiserAvatars.get(member.avatar_path) ?? null) : null,
      ),
    ),
    counts,
    memberListVisible,
  };
}

export async function listMembers(
  viewer: AuthenticatedUser,
  communityId: string,
  query: MembersQuery,
): Promise<MemberPage> {
  const client = createUserClient(viewer.accessToken);
  const row = await requireCommunity(client, communityId);
  const membership = await repository.readMembership(client, communityId, viewer.id);
  const viewerState = viewerFrom(membership);

  if (query.status === 'PENDING' && !viewerState.canManage) {
    throw AppError.forbidden('Only the owner and organisers can see join requests');
  }
  if (query.status !== 'PENDING' && row.visibility === 'PRIVATE' && !viewerState.isMember) {
    throw AppError.forbidden('Only members can see the member list of a private community');
  }

  const rows = await repository.listMembers(
    client,
    communityId,
    query.status,
    query.q,
    query.page,
    query.limit,
  );
  const avatars = await signPaths(
    client,
    'profile-avatars',
    rows.map((member) => member.avatar_path),
  );

  return {
    items: rows.map((member) =>
      toMemberView(
        member,
        member.avatar_path ? (avatars.get(member.avatar_path) ?? null) : null,
      ),
    ),
    page: query.page,
    limit: query.limit,
    hasMore: rows.length === query.limit,
  };
}

export async function listMyCommunities(viewer: AuthenticatedUser): Promise<MyCommunitiesView> {
  const client = createUserClient(viewer.accessToken);
  const memberships = await repository.listMyMemberships(client, viewer.id);
  const communityIds = [...new Set(memberships.map((row) => row.community_id))];

  const [rows, categories, taxonomy] = await Promise.all([
    repository.readCommunitiesByIds(client, communityIds),
    loadCategories(client),
    repository.readCommunityTaxonomy(client, communityIds),
  ]);
  const images = await signCommunityImages(client, rows);
  const rowById = new Map(rows.map((row) => [row.id, row]));

  const groups: MyCommunityGroup[] = [];
  for (const membership of memberships) {
    const row = rowById.get(membership.community_id);
    if (!row) continue;
    groups.push({
      membershipId: membership.id,
      role: membership.role,
      status: membership.status,
      joinedAt: membership.joined_at,
      requestedAt: membership.requested_at,
      community: toSummary(
        row,
        categories,
        row.avatar_path ? (images.avatars.get(row.avatar_path) ?? null) : null,
        row.cover_path ? (images.covers.get(row.cover_path) ?? null) : null,
        membership,
        taxonomy,
      ),
    });
  }

  const approved = groups.filter((group) => group.status === 'APPROVED');
  return {
    memberships: approved,
    pending: groups.filter((group) => group.status === 'PENDING'),
    managing: approved.filter((group) => group.role === 'OWNER' || group.role === 'ORGANISER'),
    other: groups.filter(
      (group) => group.status === 'REJECTED' || group.status === 'REMOVED' || group.status === 'LEFT',
    ),
  };
}

export async function listCategories(viewer: AuthenticatedUser): Promise<Category[]> {
  const client = createUserClient(viewer.accessToken);
  const [categories, subcategories] = await Promise.all([
    repository.readCategories(client, true),
    repository.readSubcategories(client, true),
  ]);
  const idToSlug = new Map(categories.map((category) => [category.id as string, category.slug]));
  const grouped = new Map<string, CommunitySubcategory[]>();
  for (const subcategory of subcategories) {
    const slug = idToSlug.get(subcategory.categoryId);
    if (!slug) continue;
    const list = grouped.get(slug) ?? [];
    list.push(subcategory);
    grouped.set(slug, list);
  }
  return categories.map((category) => ({
    ...category,
    subcategories: grouped.get(category.slug) ?? [],
  }));
}

export async function listAudiences(viewer: AuthenticatedUser) {
  return repository.readAudiences(createUserClient(viewer.accessToken), true);
}

export async function inviteMember(
  viewer: AuthenticatedUser,
  communityId: string,
  username: string,
): Promise<{ invitationId: string; userId: string; username: string | null; status: string }> {
  const client = createUserClient(viewer.accessToken);
  await requireCommunity(client, communityId);
  return repository.inviteCommunityMember(client, communityId, username);
}

export async function listInvitations(viewer: AuthenticatedUser, communityId: string) {
  const client = createUserClient(viewer.accessToken);
  return repository.listCommunityInvitations(client, communityId);
}

export async function acceptInvitation(viewer: AuthenticatedUser, communityId: string): Promise<CommunitySummary> {
  const client = createUserClient(viewer.accessToken);
  await repository.acceptCommunityInvitation(client, communityId);
  const row = await requireCommunity(client, communityId);
  const categories = await loadCategories(client);
  const membership = await repository.readMembership(client, communityId, viewer.id);
  const taxonomy = await repository.readCommunityTaxonomy(client, [communityId]);
  const images = await signCommunityImages(client, [row]);
  return toSummary(
    row,
    categories,
    row.avatar_path ? (images.avatars.get(row.avatar_path) ?? null) : null,
    row.cover_path ? (images.covers.get(row.cover_path) ?? null) : null,
    membership,
    taxonomy,
  );
}

export async function declineInvitation(viewer: AuthenticatedUser, communityId: string): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  await repository.declineCommunityInvitation(client, communityId);
}

export async function getRelated(viewer: AuthenticatedUser, communityId: string) {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.relatedCommunities(client, communityId, 6);
  const categories = await loadCategories(client);
  const taxonomy = await repository.readCommunityTaxonomy(client, rows.map((row) => row.id));
  const images = await signCommunityImages(client, rows);
  return rows.map((row) =>
    toSummary(
      row,
      categories,
      row.avatar_path ? (images.avatars.get(row.avatar_path) ?? null) : null,
      row.cover_path ? (images.covers.get(row.cover_path) ?? null) : null,
      null,
      taxonomy,
    ),
  );
}

export async function getRecommended(viewer: AuthenticatedUser) {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.recommendedCommunities(client, 6);
  const categories = await loadCategories(client);
  const taxonomy = await repository.readCommunityTaxonomy(client, rows.map((row) => row.id));
  const images = await signCommunityImages(client, rows);
  const memberships = await repository.readMyMembershipsFor(client, viewer.id, rows.map((row) => row.id));
  const membershipByCommunity = new Map(memberships.map((row) => [row.community_id, row]));
  return rows.map((row) =>
    toSummary(
      row,
      categories,
      row.avatar_path ? (images.avatars.get(row.avatar_path) ?? null) : null,
      row.cover_path ? (images.covers.get(row.cover_path) ?? null) : null,
      membershipByCommunity.get(row.id) ?? null,
      taxonomy,
    ),
  );
}

export async function listCountries(viewer: AuthenticatedUser) {
  return repository.listCountries(createUserClient(viewer.accessToken));
}

export async function listCities(viewer: AuthenticatedUser, country?: string) {
  return repository.listCities(createUserClient(viewer.accessToken), country);
}

// ------------------------------------------------------------- mutations

export async function createCommunity(
  viewer: AuthenticatedUser,
  input: CreateCommunityInput,
): Promise<CommunitySummary> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.createCommunity(client, {
    name: input.name,
    description: input.description,
    country: input.isGlobal ? null : input.country ?? null,
    countryCode: input.isGlobal ? null : input.countryCode ?? null,
    city: input.isGlobal ? null : input.city ?? null,
    category: input.category,
    visibility: input.visibility,
    joinPolicy: input.joinPolicy,
    audienceDescription: input.audienceDescription,
    guidelines: input.guidelines,
    subcategoryIds: input.subcategoryIds,
    audienceIds: input.audienceIds,
    tags: input.tags,
  });
  const [categories, membership, taxonomy] = await Promise.all([
    loadCategories(client),
    repository.readMembership(client, row.id, viewer.id),
    repository.readCommunityTaxonomy(client, [row.id]),
  ]);

  return toSummary(
    row,
    categories,
    null,
    null,
    membership,
    taxonomy,
  );
}

export async function updateCommunity(
  viewer: AuthenticatedUser,
  communityId: string,
  input: UpdateCommunityInput,
): Promise<CommunitySummary> {
  const client = createUserClient(viewer.accessToken);
  const current = await requireCommunity(client, communityId);

  const membership = await repository.readMembership(client, communityId, viewer.id);
  if (!viewerFrom(membership).canManage) {
    throw AppError.forbidden('Only the owner and organisers can change this community');
  }

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.isGlobal === true) {
    patch.country = null;
    patch.city = null;
    patch.country_code = null;
  }
  if (input.country !== undefined) patch.country = input.country;
  if (input.countryCode !== undefined) patch.country_code = input.countryCode;
  if (input.city !== undefined) patch.city = input.city;
  if (input.category !== undefined) patch.category = input.category;
  if (input.visibility !== undefined) patch.visibility = input.visibility;
  if (input.joinPolicy !== undefined) patch.join_policy = input.joinPolicy;
  if (input.audienceDescription !== undefined) patch.audience_description = input.audienceDescription;
  if (input.guidelines !== undefined) patch.guidelines = input.guidelines;

  let updated = current;
  if (Object.keys(patch).length > 0) {
    const result = await repository.updateCommunity(client, communityId, patch);
    if (!result) throw AppError.forbidden('Only the owner and organisers can change this community');
    updated = result;
  }

  const taxonomyUpdate =
    input.category !== undefined ||
    input.subcategoryIds !== undefined ||
    input.audienceIds !== undefined ||
    input.tags !== undefined;

  if (taxonomyUpdate) {
    const existing = await repository.readCommunityTaxonomy(client, [communityId]);
    const existingSubcategoryIds = (existing.subcategories.get(communityId) ?? []).map((item) => item.id);
    const existingAudienceIds = (existing.audiences.get(communityId) ?? []).map((item) => item.id);
    const existingTagSlugs = (existing.tags.get(communityId) ?? []).map((item) => item.slug);
    const resolvedCategory = input.category ?? current.category;
    const resolvedSubcategoryIds =
      input.subcategoryIds !== undefined
        ? input.subcategoryIds
        : input.category !== undefined
          ? []
          : existingSubcategoryIds;
    const resolvedAudienceIds =
      input.audienceIds !== undefined ? input.audienceIds : existingAudienceIds;
    const resolvedTags = input.tags !== undefined ? input.tags : existingTagSlugs;
    await repository.updateCommunityTaxonomy(client, communityId, {
      category: resolvedCategory,
      subcategoryIds: resolvedSubcategoryIds,
      audienceIds: resolvedAudienceIds,
      tags: resolvedTags,
    });
  }

  if (Object.keys(patch).length > 0 || taxonomyUpdate) {
    await triggerCommunityUpdated({
      communityId,
      actorId: viewer.id,
      updatedAt: updated.updated_at,
    });
  }

  const [categories, images, taxonomy] = await Promise.all([
    loadCategories(client),
    signCommunityImages(client, [updated]),
    repository.readCommunityTaxonomy(client, [communityId]),
  ]);
  return toSummary(
    updated,
    categories,
    updated.avatar_path ? (images.avatars.get(updated.avatar_path) ?? null) : null,
    updated.cover_path ? (images.covers.get(updated.cover_path) ?? null) : null,
    membership,
    taxonomy,
  );
}

function assertCommunityImagePath(communityId: string, path: string): string {
  const trimmed = path.trim();
  const pattern = new RegExp(`^${communityId}/[A-Za-z0-9._-]+$`);
  if (!pattern.test(trimmed)) {
    throw AppError.badRequest('INVALID_IMAGE_PATH', 'That image does not belong to this community');
  }
  return trimmed;
}

export async function setCommunityImage(
  viewer: AuthenticatedUser,
  communityId: string,
  input: CommunityImageInput,
): Promise<CommunitySummary> {
  const client = createUserClient(viewer.accessToken);
  const path = assertCommunityImagePath(communityId, input.path);
  const row = await requireCommunity(client, communityId);

  const membership = await repository.readMembership(client, communityId, viewer.id);
  if (!viewerFrom(membership).canManage) {
    throw AppError.forbidden('Only the owner and organisers can change community images');
  }

  const updated = await repository.setCommunityImage(client, communityId, input.kind, path);
  if (!updated) throw AppError.forbidden('Only the owner and organisers can change community images');

  const bucket = input.kind === 'avatar' ? AVATAR_BUCKET : COVER_BUCKET;
  const previous = input.kind === 'avatar' ? row.avatar_path : row.cover_path;
  if (previous && previous !== path) {
    await repository.removeStorageObject(client, bucket, previous);
  }

  const categories = await loadCategories(client);
  const images = await signCommunityImages(client, [updated]);
  return toSummary(
    updated,
    categories,
    updated.avatar_path ? (images.avatars.get(updated.avatar_path) ?? null) : null,
    updated.cover_path ? (images.covers.get(updated.cover_path) ?? null) : null,
    membership,
  );
}

export async function removeCommunityImage(
  viewer: AuthenticatedUser,
  communityId: string,
  kind: 'avatar' | 'cover',
): Promise<CommunitySummary> {
  const client = createUserClient(viewer.accessToken);
  const row = await requireCommunity(client, communityId);

  const membership = await repository.readMembership(client, communityId, viewer.id);
  if (!viewerFrom(membership).canManage) {
    throw AppError.forbidden('Only the owner and organisers can change community images');
  }

  const updated = await repository.setCommunityImage(client, communityId, kind, null);
  if (!updated) throw AppError.forbidden('Only the owner and organisers can change community images');

  const bucket = kind === 'avatar' ? AVATAR_BUCKET : COVER_BUCKET;
  const previous = kind === 'avatar' ? row.avatar_path : row.cover_path;
  if (previous) await repository.removeStorageObject(client, bucket, previous);

  const categories = await loadCategories(client);
  const images = await signCommunityImages(client, [updated]);
  return toSummary(
    updated,
    categories,
    updated.avatar_path ? (images.avatars.get(updated.avatar_path) ?? null) : null,
    updated.cover_path ? (images.covers.get(updated.cover_path) ?? null) : null,
    membership,
  );
}

export async function joinCommunity(
  viewer: AuthenticatedUser,
  communityId: string,
): Promise<CommunityDetails> {
  const client = createUserClient(viewer.accessToken);
  const membership = await repository.joinCommunity(client, communityId);
  const details = await getCommunity(viewer, communityId);
  if (membership.status === 'PENDING') {
    await triggerCommunityJoinRequested({
      communityId,
      membershipId: membership.id,
      requesterId: viewer.id,
    });
  }
  return details;
}

export async function cancelRequest(
  viewer: AuthenticatedUser,
  communityId: string,
): Promise<CommunityDetails> {
  const client = createUserClient(viewer.accessToken);
  await repository.cancelRequest(client, communityId);
  return getCommunity(viewer, communityId);
}

export async function leaveCommunity(
  viewer: AuthenticatedUser,
  communityId: string,
): Promise<CommunityDetails> {
  const client = createUserClient(viewer.accessToken);
  await repository.leaveCommunity(client, communityId);
  return getCommunity(viewer, communityId);
}

export async function reviewRequest(
  viewer: AuthenticatedUser,
  communityId: string,
  membershipId: string,
  decision: 'APPROVED' | 'REJECTED',
): Promise<{ membershipId: string; status: string }> {
  const client = createUserClient(viewer.accessToken);
  const updated = await repository.reviewMembership(client, communityId, membershipId, decision);
  await triggerCommunityRequestReviewed({
    communityId,
    membershipId: updated.id,
    userId: updated.user_id,
    decision,
  });
  return { membershipId: updated.id, status: updated.status };
}

export async function setMemberRole(
  viewer: AuthenticatedUser,
  communityId: string,
  membershipId: string,
  role: 'ORGANISER' | 'MEMBER',
): Promise<{ membershipId: string; role: string }> {
  const client = createUserClient(viewer.accessToken);
  const updated = await repository.setMemberRole(client, communityId, membershipId, role);
  return { membershipId: updated.id, role: updated.role };
}

export async function removeMember(
  viewer: AuthenticatedUser,
  communityId: string,
  membershipId: string,
): Promise<{ membershipId: string; status: string }> {
  const client = createUserClient(viewer.accessToken);
  const updated = await repository.removeMember(client, communityId, membershipId);
  await triggerCommunityMemberRemoved({
    communityId,
    membershipId: updated.id,
    userId: updated.user_id,
  });
  return { membershipId: updated.id, status: updated.status };
}

export async function transferOwnership(
  viewer: AuthenticatedUser,
  communityId: string,
  newOwnerUserId: string,
): Promise<CommunityDetails> {
  const client = createUserClient(viewer.accessToken);
  await repository.transferOwnership(client, communityId, newOwnerUserId);
  await triggerCommunityOwnershipTransferred({
    communityId,
    newOwnerId: newOwnerUserId,
    transferredAt: new Date().toISOString(),
  });
  return getCommunity(viewer, communityId);
}
