import { apiRequest } from '../../../services/api';
import { requireSupabase, supabase } from '../../../services/supabase';
import type {
  Interest,
  OwnProfile,
  UpdateInterestsInput,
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

export function updateMyInterests(input: UpdateInterestsInput): Promise<OwnProfile> {
  return apiRequest<OwnProfile>('/profiles/me/interests', {
    method: 'PUT',
    body: input,
    auth: true,
  });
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
  if (file.size === 0) {
    return 'The selected image is empty.';
  }
  return null;
}

async function validateAvatarContent(file: File): Promise<void> {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
    bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a &&
    bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isWebp =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 &&
    bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 &&
    bytes[10] === 0x42 && bytes[11] === 0x50;
  if (!isJpeg && !isPng && !isWebp) {
    throw new Error('The image appears to be corrupted or is not a supported image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        if (image.naturalWidth < 1 || image.naturalHeight < 1) {
          reject(new Error('The image has invalid dimensions.'));
        } else {
          resolve();
        }
      };
      image.onerror = () => reject(new Error('The image appears to be corrupted.'));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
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
  await validateAvatarContent(file);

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
    // The server may have committed the profile reference before a response or
    // follow-up read failed. Deleting here could leave the profile pointing at
    // a missing image. Leave unreferenced uploads for safe storage maintenance.
    throw caught;
  }
}

export function removeAvatar(): Promise<OwnProfile> {
  return apiRequest<OwnProfile>('/profiles/me/avatar', { method: 'DELETE', auth: true });
}
