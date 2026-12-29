export type CommunityVisibility = 'PUBLIC' | 'PRIVATE';
export type CommunityJoinPolicy = 'OPEN' | 'APPROVAL' | 'INVITE_ONLY';
export type MembershipRole = 'OWNER' | 'ORGANISER' | 'COMMUNITY_ADMIN' | 'MODERATOR' | 'MEMBER';
export type MembershipStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REMOVED' | 'LEFT';
export type CommunitySort = 'recent' | 'name' | 'popular';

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

export interface Category {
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

export interface CommunityFilters {
  q?: string;
  country?: string;
  countryCode?: string;
  city?: string;
  category?: string;
  subcategory?: string;
  audience?: string;
  tag?: string;
  global?: boolean;
  visibility?: CommunityVisibility | 'ALL';
  joinPolicy?: CommunityJoinPolicy;
  sort?: CommunitySort;
  page?: number;
}

export interface CreateCommunityInput {
  name: string;
  description: string;
  country?: string;
  countryCode?: string;
  city?: string;
  isGlobal?: boolean;
  category: string;
  visibility: CommunityVisibility;
  joinPolicy: CommunityJoinPolicy;
  subcategoryIds?: string[];
  audienceIds?: string[];
  tags?: string[];
  audienceDescription?: string;
  guidelines?: string;
}

export type UpdateCommunityInput = Partial<CreateCommunityInput>;

export interface CommunityImageInput {
  kind: 'avatar' | 'cover';
  path: string;
}

export const COMMUNITY_PAGE_SIZE = 12;
export const MEMBER_PAGE_SIZE = 20;
