export const COMMUNITY_VISIBILITIES = ['PUBLIC', 'PRIVATE'] as const;
export type CommunityVisibility = (typeof COMMUNITY_VISIBILITIES)[number];

export const COMMUNITY_JOIN_POLICIES = ['OPEN', 'APPROVAL', 'INVITE_ONLY'] as const;
export type CommunityJoinPolicy = (typeof COMMUNITY_JOIN_POLICIES)[number];

export const MEMBERSHIP_ROLES = ['OWNER', 'ORGANISER', 'COMMUNITY_ADMIN', 'MODERATOR', 'MEMBER'] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const MEMBERSHIP_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'REMOVED',
  'LEFT',
  'SUSPENDED',
] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const COMMUNITY_SORTS = ['recent', 'name', 'popular'] as const;
export type CommunitySort = (typeof COMMUNITY_SORTS)[number];

/** public.communities as PostgREST returns it. */
export interface CommunityRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  country: string | null;
  city: string | null;
  country_code: string | null;
  category: string;
  visibility: CommunityVisibility;
  join_policy: CommunityJoinPolicy;
  avatar_path: string | null;
  cover_path: string | null;
  created_by: string | null;
  member_count: number;
  audience_description: string | null;
  guidelines: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommunitySubcategory {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

export interface CommunityAudience {
  id: string;
  slug: string;
  label: string;
  sortOrder: number;
  isActive: boolean;
}

export interface CommunityTag {
  id: string;
  slug: string;
  name: string;
}

/** public.community_memberships as PostgREST returns it. */
export interface MembershipRow {
  id: string;
  community_id: string;
  user_id: string;
  role: MembershipRole;
  status: MembershipStatus;
  requested_at: string;
  approved_at: string | null;
  approved_by: string | null;
  joined_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Row shape returned by public.list_community_members(). */
export interface MemberRow {
  membership_id: string;
  user_id: string;
  role: MembershipRole;
  status: MembershipStatus;
  joined_at: string | null;
  requested_at: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
}

export interface Category {
  id?: string;
  slug: string;
  name: string;
  description?: string;
  icon?: string;
  displayOrder?: number;
  isActive?: boolean;
  subcategories?: CommunitySubcategory[];
}

export interface CommunityViewer {
  isMember: boolean;
  role: MembershipRole | null;
  status: MembershipStatus | null;
  canManage: boolean;
  isOwner: boolean;
  hasInvitation?: boolean;
}

export interface CommunitySummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  country: string | null;
  city: string | null;
  countryCode: string | null;
  category: Category;
  visibility: CommunityVisibility;
  joinPolicy: CommunityJoinPolicy;
  avatarUrl: string | null;
  coverUrl: string | null;
  memberCount: number;
  audienceDescription: string | null;
  guidelines: string | null;
  subcategories: CommunitySubcategory[];
  audiences: CommunityAudience[];
  tags: CommunityTag[];
  createdAt: string;
  updatedAt: string;
  viewer: CommunityViewer;
}

export interface CommunityMemberView {
  membershipId: string;
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  role: MembershipRole;
  status: MembershipStatus;
  joinedAt: string | null;
  requestedAt: string;
}

export interface CommunityDetails extends CommunitySummary {
  organisers: CommunityMemberView[];
  counts: { approved: number; pending: number } | null;
  memberListVisible: boolean;
}

export interface CommunityPage {
  items: CommunitySummary[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface MemberPage {
  items: CommunityMemberView[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface MyCommunityGroup {
  membershipId: string;
  role: MembershipRole;
  status: MembershipStatus;
  joinedAt: string | null;
  requestedAt: string;
  community: CommunitySummary;
}

export interface MyCommunitiesView {
  memberships: MyCommunityGroup[];
  pending: MyCommunityGroup[];
  managing: MyCommunityGroup[];
  other: MyCommunityGroup[];
}

export interface CommunityFilterValue {
  value: string;
  label: string;
  count: number;
  countryCode?: string | null;
}

export interface CommunityCityFilterValue extends CommunityFilterValue {
  country: string | null;
  countryCode?: string | null;
}

export interface ListCommunitiesOptions {
  term?: string;
  country?: string;
  city?: string;
  category?: string;
  subcategory?: string;
  audience?: string;
  tag?: string;
  countryCode?: string;
  global?: boolean;
  visibility?: CommunityVisibility | 'ALL';
  // Communities the caller belongs to. Used so a PRIVATE or ALL filter can
  // never list a private community the caller is not a member of.
  membershipCommunityIds?: string[];
  joinPolicy?: CommunityJoinPolicy;
  sort: CommunitySort;
  page: number;
  limit: number;
}

export const COMMUNITY_COLUMNS =
  'id, name, slug, description, country, city, country_code, category, visibility, join_policy, avatar_path, cover_path, created_by, member_count, audience_description, guidelines, created_at, updated_at';

export const MEMBERSHIP_COLUMNS =
  'id, community_id, user_id, role, status, requested_at, approved_at, approved_by, joined_at, created_at, updated_at';

export const AVATAR_BUCKET = 'community-avatars';
export const COVER_BUCKET = 'community-covers';
export const AVATAR_MAX_BYTES = 4 * 1024 * 1024;
export const COVER_MAX_BYTES = 8 * 1024 * 1024;
