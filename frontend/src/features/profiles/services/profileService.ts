import { apiRequest } from '../../../services/api';
import { requireSupabase, supabase } from '../../../services/supabase';
import type {
  Interest,
  OwnProfile,
  UpdatePrivacyInput,
  UpdateProfileInput,
  VisibleProfile,
} from '../../../types';

export const AVATAR_BUCKET = 'profile-avatars';
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function getMyProfile(): Promise<OwnProfile> {
  return apiRequest<OwnProfile>('/profiles/me', { auth: true });
}

export function updateMyProfile(input: UpdateProfileInput): Promise<OwnProfile> {
  return apiRequest<OwnProfile>('/profiles/me', { method: 'PATCH', body: input, auth: true });
}

export function updateMyPrivacy(input: UpdatePrivacyInput): Promise<OwnProfile> {
  return apiRequest<OwnProfile>('/profiles/me/privacy', {
    method: 'PATCH',
    body: input,
    auth: true,
  });
}

export function getProfileById(userId: string): Promise<VisibleProfile> {
  return apiRequest<VisibleProfile>(`/profiles/${userId}`, { auth: true });
}

export function listInterests(): Promise<Interest[]> {
  return apiRequest<Interest[]>('/interests');
}

/** Checks the file before upload, so the user gets a clear message early. */
export function validateAvatarFile(file: File): string | null {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) {
    return 'Use a JPEG, PNG or WebP image.';
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return 'The image is larger than 5 MB. Choose a smaller file.';
  }
  return null;
}

/**
 * Uploads to "<user-id>/avatar-<time>.<ext>" in the private bucket, then tells
 * the backend to store the path. The storage policy enforces the same folder
 * rule, so a modified request cannot write into another user's folder.
 */
export async function uploadAvatar(userId: string, file: File): Promise<OwnProfile> {
  requireSupabase();

  const problem = validateAvatarFile(file);
  if (problem) throw new Error(problem);

  const extension = EXTENSIONS[file.type] ?? 'bin';
  const path = `${userId}/avatar-${Date.now()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    if (uploadError.message.toLowerCase().includes('row-level security')) {
      throw new Error('You are not allowed to upload to this folder.');
    }
    throw new Error('The image could not be uploaded. Please try again.');
  }

  try {
    return await apiRequest<OwnProfile>('/profiles/me/avatar', {
      method: 'PUT',
      body: { path },
      auth: true,
    });
  } catch (caught) {
    // The profile was not updated, so remove the file we just uploaded.
    try {
      const { error: cleanupError } = await supabase.storage.from(AVATAR_BUCKET).remove([path]);
      if (cleanupError) {
        console.error('[profiles] could not remove rejected avatar upload', {
          message: cleanupError.message,
        });
      }
    } catch (cleanupError) {
      console.error('[profiles] could not remove rejected avatar upload', {
        message: cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
      });
    }
    throw caught;
  }
}

export function removeAvatar(): Promise<OwnProfile> {
  return apiRequest<OwnProfile>('/profiles/me/avatar', { method: 'DELETE', auth: true });
}
