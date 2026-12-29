import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserClient, getAdminClient, getAuthClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import { isValidAvatarImage } from './avatar.validation.js';
import { calculateProfileCompletion } from './profile.completion.js';
import {
  PROFILE_COLUMNS,
  type Interest,
  type OwnProfile,
  type ProfileRow,
  type VisibleProfile,
} from './profile.types.js';
import type {
  UpdateInterestsInput,
  UpdatePrivacyInput,
  UpdateProfileInput,
} from './profile.validation.js';

const AVATAR_BUCKET = 'profile-avatars';
const AVATAR_URL_TTL_SECONDS = 60 * 60;

/**
 * Maps a database error to a safe API error. Never pass the raw Postgres
 * message to the client: it can contain table or column details.
 */
function mapDbError(error: { code?: string; message?: string } | null): AppError | null {
  if (!error) return null;

  switch (error.code) {
    case '23505':
      return AppError.conflict(
        'USERNAME_TAKEN',
        'That username is already in use. Choose another one.',
      );
    case '23514':
      return AppError.badRequest('INVALID_PROFILE_FIELD', 'One profile field is not valid');
    case '23503':
      // A foreign key failed. In practice this is an interest id that does not exist.
      return AppError.badRequest('INVALID_INTEREST', 'One of the chosen interests does not exist');
    case '22P02':
      return AppError.badRequest('INVALID_IDENTIFIER', 'One value in the request is not valid');
    case '42501':
      return AppError.forbidden('You are not allowed to change this profile');
    // 42P01 is the Postgres "missing table" error. PGRST205 is how PostgREST
    // reports a table it cannot find in its schema cache.
    case '42P01':
    case 'PGRST205':
      return new AppError(
        503,
        'DATABASE_NOT_READY',
        'The profile tables are not set up on the server yet',
      );
    default:
      if (error.message?.toLowerCase().includes("could not find the table")) {
        return new AppError(
          503,
          'DATABASE_NOT_READY',
          'The profile tables are not set up on the server yet',
        );
      }
      console.error('[profiles] database error', { code: error.code, message: error.message });
      return new AppError(500, 'PROFILE_STORE_ERROR', 'The profile could not be saved');
  }
}

interface InterestRow {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  is_custom: boolean | null;
}

function toInterest(row: InterestRow): Interest {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category ?? 'Additional interests',
    isCustom: row.is_custom === true,
  };
}

const interestNotReady =
  'Interest management is not ready. Apply migration 0036 first.';
const interestFailure = new AppError(
  500,
  'INTERESTS_UPDATE_FAILED',
  'Your interests could not be saved',
);

async function readInterests(client: SupabaseClient, userId: string): Promise<Interest[]> {
  const links = await client.from('user_interests').select('interest_id').eq('user_id', userId);
  if (links.error) {
    if (links.error.code === '42P01' || links.error.code === 'PGRST205') return [];
    throw mapDbError(links.error);
  }
  const ids = (links.data ?? []).map((row: { interest_id: string }) => row.interest_id);
  if (ids.length === 0) return [];

  const { data, error } = await client
    .from('interests')
    .select('id, slug, name, category, is_custom')
    .in('id', ids)
    .order('name');
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw mapDbError(error);
  }
  return ((data ?? []) as InterestRow[]).map(toInterest);
}

async function readProfileRow(
  client: SupabaseClient,
  userId: string,
): Promise<ProfileRow | null> {
  const { data, error } = await client
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (
    error &&
    (error.code === 'PGRST204' || error.code === '42703')
  ) {
    const core = await client
      .from('profiles')
      .select(
        'id, user_id, full_name, username, country_of_residence, city_of_residence, bio, occupation, avatar_path, profile_visibility, discoverable, created_at, updated_at',
      )
      .eq('user_id', userId)
      .maybeSingle();
    if (core.error) throw mapDbError(core.error);
    if (!core.data) return null;
    return {
      ...(core.data as Omit<ProfileRow, 'languages' | 'skills' | 'show_country' | 'show_city' | 'show_interests' | 'show_professional_info' | 'show_activity_status' | 'allow_connection_requests' | 'allow_direct_messages' | 'location_discovery' | 'last_active_at'>),
      languages: [],
      skills: [],
      show_country: true,
      show_city: true,
      show_interests: true,
      show_professional_info: true,
      show_activity_status: true,
      allow_connection_requests: true,
      allow_direct_messages: true,
      location_discovery: false,
      last_active_at: null,
    };
  }

  if (error) throw mapDbError(error);
  return (data as ProfileRow | null) ?? null;
}

/**
 * Recovery path. The sign-up trigger creates the profile. If it is missing
 * (for example the trigger was added after the account), this creates it once.
 * user_id comes from the verified token, never from the request body.
 */
async function repairProfileRow(client: SupabaseClient, user: AuthenticatedUser): Promise<ProfileRow> {
  const ensured = await client.rpc('ensure_my_profile');
  if (!ensured.error) {
    const existing = await readProfileRow(client, user.id);
    if (existing) return existing;
  }

  const candidate = user.email ? (user.email.split('@')[0] ?? '').trim() : '';
  // The name column has a 2..100 character check. A short or long local part
  // must not make the insert fail, so only a valid name is kept.
  const fallbackName = candidate.length >= 2 && candidate.length <= 100 ? candidate : null;

  const inserted = await client
    .from('profiles')
    .insert({ user_id: user.id, full_name: fallbackName })
    .select(PROFILE_COLUMNS)
    .maybeSingle();

  if (!inserted.error && inserted.data) return inserted.data as ProfileRow;

  // Another request may have created it at the same time.
  const existing = await readProfileRow(client, user.id);
  if (existing) return existing;

  throw mapDbError(inserted.error) ?? new AppError(500, 'PROFILE_STORE_ERROR', 'Your profile could not be created');
}

async function signAvatarUrl(
  avatarPath: string | null,
): Promise<string | null> {
  if (!avatarPath) return null;
  try {
    const { data, error } = await getAdminClient().storage
      .from(AVATAR_BUCKET)
      .createSignedUrl(avatarPath, AVATAR_URL_TTL_SECONDS);
    if (error || !data) {
      console.error('[profiles] could not sign avatar url', { message: error?.message });
      return null;
    }
    return data.signedUrl;
  } catch (caught) {
    // An unreachable storage service must not stop the profile from loading.
    console.error('[profiles] avatar signing is not available', {
      message: caught instanceof Error ? caught.message : String(caught),
    });
    return null;
  }
}

/**
 * Every write needs the profile row. The sign-up trigger creates it, but a
 * missing row must never turn an update into a silent no-op.
 */
async function ensureProfileRow(
  client: SupabaseClient,
  user: AuthenticatedUser,
): Promise<ProfileRow> {
  const existing = await readProfileRow(client, user.id);
  return existing ?? repairProfileRow(client, user);
}

function toOwnProfile(
  row: ProfileRow,
  interests: Interest[],
  avatarUrl: string | null,
): OwnProfile {
  return {
    userId: row.user_id,
    fullName: row.full_name,
    username: row.username,
    countryOfResidence: row.country_of_residence,
    cityOfResidence: row.city_of_residence,
    bio: row.bio,
    occupation: row.occupation,
    languages: row.languages ?? [],
    skills: row.skills ?? [],
    avatarUrl,
    profileVisibility: row.profile_visibility,
    discoverable: row.discoverable,
    showCountry: row.show_country,
    showCity: row.show_city,
    showInterests: row.show_interests,
    showProfessionalInfo: row.show_professional_info,
    showActivityStatus: row.show_activity_status,
    allowConnectionRequests: row.allow_connection_requests,
    allowDirectMessages: row.allow_direct_messages,
    locationDiscovery: row.location_discovery,
    interests,
    completion: calculateProfileCompletion(row, interests),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toVisibleProfile(
  row: ProfileRow,
  interests: Interest[],
  avatarUrl: string | null,
): VisibleProfile {
  return {
    userId: row.user_id,
    fullName: row.full_name,
    username: row.username,
    countryOfResidence: row.show_country ? row.country_of_residence : null,
    cityOfResidence: row.show_city ? row.city_of_residence : null,
    bio: row.bio,
    occupation: row.show_professional_info ? row.occupation : null,
    languages: row.show_professional_info ? (row.languages ?? []) : [],
    skills: row.show_professional_info ? (row.skills ?? []) : [],
    avatarUrl,
    profileVisibility: row.profile_visibility,
    interests: row.show_interests ? interests : [],
    createdAt: row.created_at,
  };
}

export async function getOwnProfile(user: AuthenticatedUser): Promise<OwnProfile> {
  const client = createUserClient(user.accessToken);
  const row = await ensureProfileRow(client, user);
  const [interests, avatarUrl] = await Promise.all([
    readInterests(client, user.id),
    signAvatarUrl(row.avatar_path),
  ]);
  return toOwnProfile(row, interests, avatarUrl);
}

/**
 * Replaces the caller's own interests atomically through the SECURITY DEFINER
 * RPC. The RPC derives the user from auth.uid(), validates the ids, reuses or
 * creates custom interests, and removes old links in one transaction.
 */
async function applyInterests(
  client: SupabaseClient,
  interestIds: string[],
  customInterests: string[] = [],
): Promise<void> {
  const { error } = await client.rpc('user_interests_set', {
    p_interest_ids: interestIds,
    p_custom_interests: customInterests,
  });
  if (error) {
    throw mapPhaseError(error, interestNotReady, interestFailure);
  }
}

export async function setInterests(
  user: AuthenticatedUser,
  input: UpdateInterestsInput,
): Promise<OwnProfile> {
  const client = createUserClient(user.accessToken);
  await ensureProfileRow(client, user);
  await applyInterests(client, input.interestIds, input.customInterests ?? []);
  return getOwnProfile(user);
}

export async function updateProfile(
  user: AuthenticatedUser,
  input: UpdateProfileInput,
): Promise<OwnProfile> {
  const client = createUserClient(user.accessToken);
  // Create the row first, so the update below cannot match zero rows.
  await ensureProfileRow(client, user);

  const patch: Record<string, unknown> = {};
  if (input.fullName !== undefined) patch.full_name = input.fullName;
  if (input.username !== undefined) patch.username = input.username;
  if (input.countryOfResidence !== undefined) patch.country_of_residence = input.countryOfResidence;
  if (input.cityOfResidence !== undefined) patch.city_of_residence = input.cityOfResidence;
  if (input.bio !== undefined) patch.bio = input.bio;
  if (input.occupation !== undefined) patch.occupation = input.occupation;
  if (input.languages !== undefined) {
    patch.languages = [...new Set(input.languages.map((item) => item.trim()).filter(Boolean))];
  }
  if (input.skills !== undefined) {
    patch.skills = [...new Set(input.skills.map((item) => item.trim()).filter(Boolean))];
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await client.from('profiles').update(patch).eq('user_id', user.id);
    if (error) throw mapDbError(error);
  }

  if (input.interestIds !== undefined) {
    await applyInterests(client, input.interestIds);
  }

  return getOwnProfile(user);
}

export async function updatePrivacy(
  user: AuthenticatedUser,
  input: UpdatePrivacyInput,
): Promise<OwnProfile> {
  const client = createUserClient(user.accessToken);
  const existing = await ensureProfileRow(client, user);
  const isPrivate = input.profileVisibility === 'PRIVATE';
  const discoverable = isPrivate ? false : input.discoverable;
  const patch: Record<string, unknown> = {
    profile_visibility: input.profileVisibility,
    discoverable,
    location_discovery:
      isPrivate || !discoverable
        ? false
        : (input.locationDiscovery ?? existing.location_discovery),
    allow_direct_messages: true,
  };
  const optional: [keyof typeof input, string][] = [
    ['showCountry', 'show_country'],
    ['showCity', 'show_city'],
    ['showInterests', 'show_interests'],
    ['showProfessionalInfo', 'show_professional_info'],
    ['showActivityStatus', 'show_activity_status'],
    ['allowConnectionRequests', 'allow_connection_requests'],
  ];
  for (const [inputKey, column] of optional) {
    const value = input[inputKey];
    if (value !== undefined) patch[column] = value;
  }
  const { error } = await client.from('profiles').update(patch).eq('user_id', user.id);
  if (error) throw mapDbError(error);
  return getOwnProfile(user);
}

function assertOwnAvatarPath(user: AuthenticatedUser, path: string): string {
  const trimmed = path.trim();
  // The first folder must be the caller's user id. This is a cheap server-side
  // check; the storage policy enforces the same rule in the database.
  const pattern = new RegExp(`^${user.id}/[A-Za-z0-9._-]+$`);
  if (!pattern.test(trimmed)) {
    throw AppError.badRequest('INVALID_AVATAR_PATH', 'That image does not belong to your account');
  }
  return trimmed;
}

export async function setAvatar(user: AuthenticatedUser, path: string): Promise<OwnProfile> {
  const client = createUserClient(user.accessToken);
  const avatarPath = assertOwnAvatarPath(user, path);

  // Storage confirmation uses the trusted backend client after the caller's
  // path has been bound to their own UUID above. This verifies the real object
  // without depending on a client-side SELECT policy for a private bucket.
  const { data: uploadedImage, error: downloadError } = await getAdminClient().storage
    .from(AVATAR_BUCKET)
    .download(avatarPath);
  if (downloadError) {
    console.error('[profiles] could not verify uploaded avatar', {
      code: downloadError.statusCode,
      message: downloadError.message,
    });
    throw new AppError(
      503,
      'IMAGE_VERIFICATION_FAILED',
      'The image could not be verified in Storage. Your existing profile picture is unchanged.',
    );
  }
  if (!uploadedImage || !(await isValidAvatarImage(uploadedImage))) {
    throw AppError.badRequest(
      'INVALID_AVATAR_FILE',
      'Upload a valid JPEG, PNG or WebP image no larger than 5 MB.',
    );
  }

  const current = await ensureProfileRow(client, user);

  const { error } = await client
    .from('profiles')
    .update({ avatar_path: avatarPath })
    .eq('user_id', user.id);
  if (error) throw mapDbError(error);

  // Remove the previous file so the bucket has no orphaned objects.
  if (current.avatar_path && current.avatar_path !== avatarPath) {
    await removeAvatarObject(client, current.avatar_path);
  }

  return getOwnProfile(user);
}

export async function clearAvatar(user: AuthenticatedUser): Promise<OwnProfile> {
  const client = createUserClient(user.accessToken);
  const current = await ensureProfileRow(client, user);

  const { error } = await client
    .from('profiles')
    .update({ avatar_path: null })
    .eq('user_id', user.id);
  if (error) throw mapDbError(error);

  if (current.avatar_path) await removeAvatarObject(client, current.avatar_path);
  return getOwnProfile(user);
}

async function removeAvatarObject(client: SupabaseClient, path: string): Promise<void> {
  try {
    const { error } = await client.storage.from(AVATAR_BUCKET).remove([path]);
    if (error) {
      // The profile is already correct. A leftover file is a clean-up task, not a
      // failed request, so log it and continue.
      console.error('[profiles] could not remove old avatar', { message: error.message });
    }
  } catch (caught) {
    console.error('[profiles] could not remove old avatar', {
      message: caught instanceof Error ? caught.message : String(caught),
    });
  }
}

export async function getVisibleProfile(
  viewer: AuthenticatedUser,
  targetUserId: string,
): Promise<VisibleProfile> {
  const client = createUserClient(viewer.accessToken);
  const row = await readProfileRow(client, targetUserId);

  // RLS hides rows the viewer may not read, so a private profile of another
  // member looks exactly like a missing one. That is intended.
  if (!row) throw AppError.notFound('That profile was not found');

  const [interests, avatarUrl] = await Promise.all([
    readInterests(client, targetUserId),
    signAvatarUrl(row.avatar_path),
  ]);
  return toVisibleProfile(row, interests, avatarUrl);
}

export async function listInterests(): Promise<Interest[]> {
  // Only predefined interests form the catalogue. A member's custom entries
  // come back with their selected interests on the profile itself.
  const { data, error } = await getAuthClient()
    .from('interests')
    .select('id, slug, name, category, is_custom, sort_order')
    .eq('is_custom', false)
    .order('sort_order')
    .order('name');
  if (error) throw mapDbError(error);
  return ((data ?? []) as InterestRow[]).map(toInterest);
}

export { AVATAR_BUCKET };
