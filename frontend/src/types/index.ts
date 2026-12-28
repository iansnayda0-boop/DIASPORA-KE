export type AppRole =
  | 'VISITOR'
  | 'DIASPORA_MEMBER'
  | 'COMMUNITY_ORGANISER'
  | 'MODERATOR'
  | 'ADMINISTRATOR';

export type ProfileVisibility = 'PUBLIC' | 'MEMBERS' | 'PRIVATE';

export interface Interest {
  id: string;
  slug: string;
  name: string;
}

export interface ProfileCompletion {
  percentage: number;
  nextSteps: string[];
}

/** Full profile. Returned only to its owner. */
export interface OwnProfile {
  userId: string;
  fullName: string | null;
  username: string | null;
  countryOfResidence: string | null;
  cityOfResidence: string | null;
  bio: string | null;
  occupation: string | null;
  avatarUrl: string | null;
  profileVisibility: ProfileVisibility;
  discoverable: boolean;
  interests: Interest[];
  completion: ProfileCompletion;
  createdAt: string;
  updatedAt: string;
}

/** What another signed-in member may see. */
export interface VisibleProfile {
  userId: string;
  fullName: string | null;
  username: string | null;
  countryOfResidence: string | null;
  cityOfResidence: string | null;
  bio: string | null;
  occupation: string | null;
  avatarUrl: string | null;
  profileVisibility: ProfileVisibility;
  interests: Interest[];
  createdAt: string;
}

export interface UpdateProfileInput {
  fullName?: string;
  username?: string | null;
  countryOfResidence?: string | null;
  cityOfResidence?: string | null;
  bio?: string | null;
  occupation?: string | null;
  interestIds?: string[];
}

export interface UpdatePrivacyInput {
  profileVisibility: ProfileVisibility;
  discoverable: boolean;
}

export interface AuthUserView {
  id: string;
  email: string | null;
  emailVerified: boolean;
  role: AppRole | null;
  roleSlug: string | null;
  roleName: string | null;
  permissions: string[];
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'UNKNOWN';
  restriction: { reason: string; expiresAt: string | null } | null;
}

export interface AuthProfileSummary {
  exists: boolean;
  fullName: string | null;
  username: string | null;
  needsCompletion: boolean;
}

export interface AuthMeView {
  user: AuthUserView;
  profile: AuthProfileSummary;
}
