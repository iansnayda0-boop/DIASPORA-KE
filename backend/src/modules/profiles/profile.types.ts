import type { ProfileVisibility } from '../../types/auth.js';

export interface Interest {
  id: string;
  slug: string;
  name: string;
}

export interface ProfileCompletion {
  percentage: number;
  nextSteps: string[];
}

/** Shape of a row in public.profiles as PostgREST returns it. */
export interface ProfileRow {
  id: string;
  user_id: string;
  full_name: string | null;
  username: string | null;
  country_of_residence: string | null;
  city_of_residence: string | null;
  bio: string | null;
  occupation: string | null;
  avatar_path: string | null;
  profile_visibility: ProfileVisibility;
  discoverable: boolean;
  created_at: string;
  updated_at: string;
}

/** Full profile, returned only to its owner and to moderators. */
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

export const PROFILE_COLUMNS =
  'id, user_id, full_name, username, country_of_residence, city_of_residence, bio, occupation, avatar_path, profile_visibility, discoverable, created_at, updated_at';
