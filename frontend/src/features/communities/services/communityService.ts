import { apiRequest } from '../../../services/api';
import { requireSupabase, supabase } from '../../../services/supabase';
import {
  COMMUNITY_PAGE_SIZE,
  MEMBER_PAGE_SIZE,
  type Category,
  type CommunityCityFilterValue,
  type CommunityDetails,
  type CommunityFilterValue,
  type CommunityFilters,
  type CommunityPage,
  type CommunitySummary,
  type CreateCommunityInput,
  type MemberPage,
  type MembershipRole,
  type MembershipStatus,
  type MyCommunitiesView,
  type UpdateCommunityInput,
} from '../types';

export function communityQuery(filters: CommunityFilters, limit = COMMUNITY_PAGE_SIZE): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.country) params.set('country', filters.country);
  if (filters.city) params.set('city', filters.city);
  if (filters.category) params.set('category', filters.category);
  if (filters.visibility) params.set('visibility', filters.visibility);
  if (filters.joinPolicy) params.set('joinPolicy', filters.joinPolicy);
  if (filters.sort) params.set('sort', filters.sort);
  params.set('page', String(filters.page ?? 1));
  params.set('limit', String(limit));
  return params.toString();
}

export function listCommunities(
  filters: CommunityFilters,
  signal?: AbortSignal,
): Promise<CommunityPage> {
  return apiRequest<CommunityPage>(`/communities?${communityQuery(filters)}`, {
    auth: true,
    signal,
  });
}

export function getCommunity(id: string, signal?: AbortSignal): Promise<CommunityDetails> {
  return apiRequest<CommunityDetails>(`/communities/${id}`, { auth: true, signal });
}

export function acceptCommunityInvitation(communityId: string, signal?: AbortSignal): Promise<CommunitySummary> {
  return apiRequest<CommunitySummary>(`/communities/${communityId}/invitations/accept`, {
    method: 'POST',
    auth: true,
    signal,
  });
}

export function declineCommunityInvitation(communityId: string, signal?: AbortSignal): Promise<void> {
  return apiRequest<void>(`/communities/${communityId}/invitations/decline`, {
    method: 'POST',
    auth: true,
    signal,
  });
}

export function listCommunityInvitations(communityId: string, signal?: AbortSignal): Promise<{ id: string; userId: string; username: string | null; fullName: string | null; avatarPath: string | null; status: string; createdAt: string; respondedAt: string | null }[]> {
  return apiRequest<{ id: string; userId: string; username: string | null; fullName: string | null; avatarPath: string | null; status: string; createdAt: string; respondedAt: string | null }[]>(`/communities/${communityId}/invitations`, { auth: true, signal });
}

export async function createCommunity(input: CreateCommunityInput): Promise<CommunitySummary> {
  return apiRequest<CommunitySummary>('/communities', {
    method: 'POST',
    body: {
      name: input.name,
      description: input.description,
      country: input.country ?? null,
      countryCode: input.countryCode ?? null,
      city: input.city ?? null,
      isGlobal: input.isGlobal ?? false,
      category: input.category,
      visibility: input.visibility,
      joinPolicy: input.joinPolicy,
      subcategoryIds: input.subcategoryIds ?? [],
      audienceIds: input.audienceIds ?? [],
      tags: input.tags ?? [],
      audienceDescription: input.audienceDescription ?? null,
      guidelines: input.guidelines ?? null,
    },
    auth: true,
  });
}

export function updateCommunity(
  id: string,
  input: UpdateCommunityInput,
): Promise<CommunitySummary> {
  return apiRequest<CommunitySummary>(`/communities/${id}`, {
    method: 'PATCH',
    body: input,
    auth: true,
  });
}

export function listMembers(
  id: string,
  options: { status?: MembershipStatus; q?: string; page?: number } = {},
  signal?: AbortSignal,
): Promise<MemberPage> {
  const params = new URLSearchParams();
  params.set('status', options.status ?? 'APPROVED');
  if (options.q) params.set('q', options.q);
  params.set('page', String(options.page ?? 1));
  params.set('limit', String(MEMBER_PAGE_SIZE));
  return apiRequest<MemberPage>(`/communities/${id}/members?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function listRequests(
  id: string,
  options: { q?: string; page?: number } = {},
  signal?: AbortSignal,
): Promise<MemberPage> {
  const params = new URLSearchParams();
  if (options.q) params.set('q', options.q);
  params.set('page', String(options.page ?? 1));
  return apiRequest<MemberPage>(`/communities/${id}/requests?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function joinCommunity(id: string): Promise<CommunityDetails> {
  return apiRequest<CommunityDetails>(`/communities/${id}/join`, {
    method: 'POST',
    auth: true,
  });
}

export function cancelRequest(id: string): Promise<CommunityDetails> {
  return apiRequest<CommunityDetails>(`/communities/${id}/request`, {
    method: 'DELETE',
    auth: true,
  });
}

export function leaveCommunity(id: string): Promise<CommunityDetails> {
  return apiRequest<CommunityDetails>(`/communities/${id}/leave`, {
    method: 'POST',
    auth: true,
  });
}

export function reviewRequest(
  id: string,
  membershipId: string,
  decision: 'APPROVED' | 'REJECTED',
): Promise<{ membershipId: string; status: string }> {
  return apiRequest(`/communities/${id}/requests/${membershipId}`, {
    method: 'PATCH',
    body: { decision },
    auth: true,
  });
}

export function setMemberRole(
  id: string,
  membershipId: string,
  role: Exclude<MembershipRole, 'OWNER'>,
): Promise<{ membershipId: string; role: string }> {
  return apiRequest(`/communities/${id}/members/${membershipId}/role`, {
    method: 'PATCH',
    body: { role },
    auth: true,
  });
}

export function removeMember(
  id: string,
  membershipId: string,
): Promise<{ membershipId: string; status: string }> {
  return apiRequest(`/communities/${id}/members/${membershipId}`, {
    method: 'DELETE',
    auth: true,
  });
}

export function transferOwnership(id: string, userId: string): Promise<CommunityDetails> {
  return apiRequest<CommunityDetails>(`/communities/${id}/transfer-ownership`, {
    method: 'POST',
    body: { userId },
    auth: true,
  });
}

export function listMyCommunities(signal?: AbortSignal): Promise<MyCommunitiesView> {
  return apiRequest<MyCommunitiesView>('/communities/me', { auth: true, signal });
}

export function listCategories(signal?: AbortSignal): Promise<Category[]> {
  return apiRequest<Category[]>('/communities/categories', { auth: true, signal });
}

export function listAudiences(signal?: AbortSignal): Promise<{ id: string; slug: string; label: string }[]> {
  return apiRequest<{ id: string; slug: string; label: string }[]>('/communities/audiences', { auth: true, signal });
}

export function getRelatedCommunities(id: string, signal?: AbortSignal): Promise<CommunitySummary[]> {
  return apiRequest<CommunitySummary[]>(`/communities/${id}/related`, { auth: true, signal });
}

export function getRecommendedCommunities(signal?: AbortSignal): Promise<CommunitySummary[]> {
  return apiRequest<CommunitySummary[]>('/communities/recommended', { auth: true, signal });
}

export function listCommunityCountries(signal?: AbortSignal): Promise<CommunityFilterValue[]> {
  return apiRequest<CommunityFilterValue[]>('/communities/countries', { auth: true, signal });
}

export function listCommunityCities(
  country?: string,
  signal?: AbortSignal,
): Promise<CommunityCityFilterValue[]> {
  const query = country ? `?country=${encodeURIComponent(country)}` : '';
  return apiRequest<CommunityCityFilterValue[]>(`/communities/cities${query}`, {
    auth: true,
    signal,
  });
}

// ------------------------------------------------------------- images

export const IMAGE_RULES = {
  avatar: { bucket: 'community-avatars', maxBytes: 4 * 1024 * 1024 },
  cover: { bucket: 'community-covers', maxBytes: 8 * 1024 * 1024 },
} as const;

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function validateCommunityImage(kind: 'avatar' | 'cover', file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return 'Use a JPEG, PNG or WebP image.';
  }
  const limitMb = Math.round(IMAGE_RULES[kind].maxBytes / (1024 * 1024));
  if (file.size > IMAGE_RULES[kind].maxBytes) {
    return `The image is larger than ${limitMb} MB. Choose a smaller file.`;
  }
  return null;
}

/**
 * Uploads to "<community-id>/<kind>-<time>.<ext>". The storage policy checks
 * that the signed-in user manages that community, so a modified request cannot
 * write into another community's folder.
 */
export async function uploadCommunityImage(
  communityId: string,
  kind: 'avatar' | 'cover',
  file: File,
): Promise<CommunitySummary> {
  requireSupabase();

  const problem = validateCommunityImage(kind, file);
  if (problem) throw new Error(problem);

  const { bucket } = IMAGE_RULES[kind];
  const extension = EXTENSIONS[file.type] ?? 'bin';
  const path = `${communityId}/${kind}-${Date.now()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    if (uploadError.message.toLowerCase().includes('row-level security')) {
      throw new Error('You are not allowed to change this community image.');
    }
    throw new Error('The image could not be uploaded. Please try again.');
  }

  try {
    return await apiRequest<CommunitySummary>(`/communities/${communityId}/image`, {
      method: 'PUT',
      body: { kind, path },
      auth: true,
    });
  } catch (caught) {
    await supabase.storage.from(bucket).remove([path]);
    throw caught;
  }
}

export function removeCommunityImage(
  communityId: string,
  kind: 'avatar' | 'cover',
): Promise<CommunitySummary> {
  return apiRequest<CommunitySummary>(
    `/communities/${communityId}/image?kind=${kind}`,
    { method: 'DELETE', auth: true },
  );
}
