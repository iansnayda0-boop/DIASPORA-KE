export type CommunityVisibility = 'PUBLIC' | 'PRIVATE';
export type CommunityJoinPolicy = 'OPEN' | 'APPROVAL';
export type MembershipRole = 'OWNER' | 'ORGANISER' | 'MEMBER';
export type MembershipStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REMOVED' | 'LEFT';
export type CommunitySort = 'recent' | 'name' | 'popular';

export interface Category {
  slug: string;
  name: string;
}

export interface CommunityViewer {
  isMember: boolean;
  role: MembershipRole | null;
  status: MembershipStatus | null;
  canManage: boolean;
  isOwner: boolean;
}

export interface CommunitySummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  country: string;
  city: string;
  category: Category;
  visibility: CommunityVisibility;
  joinPolicy: CommunityJoinPolicy;
  avatarUrl: string | null;
  coverUrl: string | null;
  memberCount: number;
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
}

export interface CommunityCityFilterValue extends CommunityFilterValue {
  country: string | null;
}

export interface CommunityFilters {
  q?: string;
  country?: string;
  city?: string;
  category?: string;
  visibility?: CommunityVisibility | 'ALL';
  joinPolicy?: CommunityJoinPolicy;
  sort?: CommunitySort;
  page?: number;
}

export interface CreateCommunityInput {
  name: string;
  description: string;
  country: string;
  city: string;
  category: string;
  visibility: CommunityVisibility;
  joinPolicy: CommunityJoinPolicy;
}

export type UpdateCommunityInput = Partial<CreateCommunityInput>;

export interface CommunityImageInput {
  kind: 'avatar' | 'cover';
  path: string;
}

export const COMMUNITY_PAGE_SIZE = 12;
export const MEMBER_PAGE_SIZE = 20;
