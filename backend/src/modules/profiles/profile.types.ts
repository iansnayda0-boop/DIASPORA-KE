import type { ProfileVisibility } from '../../types/auth.js';

export interface Interest {
  id: string;
  slug: string;
  name: string;
  category: string;
  isCustom: boolean;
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
  languages: string[];
  skills: string[];
  avatar_path: string | null;
  profile_visibility: ProfileVisibility;
  discoverable: boolean;
  show_country: boolean;
  show_city: boolean;
  show_interests: boolean;
  show_professional_info: boolean;
  show_activity_status: boolean;
  allow_connection_requests: boolean;
  allow_direct_messages: boolean;
  location_discovery: boolean;
  last_active_at: string | null;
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
  languages: string[];
  skills: string[];
  avatarUrl: string | null;
  profileVisibility: ProfileVisibility;
  discoverable: boolean;
  showCountry: boolean;
  showCity: boolean;
  showInterests: boolean;
  showProfessionalInfo: boolean;
  showActivityStatus: boolean;
  allowConnectionRequests: boolean;
  allowDirectMessages: boolean;
  locationDiscovery: boolean;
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
  languages: string[];
  skills: string[];
  avatarUrl: string | null;
  profileVisibility: ProfileVisibility;
  interests: Interest[];
  createdAt: string;
}

export const PROFILE_COLUMNS =
  'id, user_id, full_name, username, country_of_residence, city_of_residence, bio, occupation, languages, skills, avatar_path, profile_visibility, discoverable, show_country, show_city, show_interests, show_professional_info, show_activity_status, allow_connection_requests, allow_direct_messages, location_discovery, last_active_at, created_at, updated_at';
