import { describe, expect, it } from 'vitest';
import {
  avatarPathSchema,
  profileIdSchema,
  updateInterestsSchema,
  updatePrivacySchema,
  updateProfileSchema,
} from '../src/modules/profiles/profile.validation.js';
import { isValidAvatarImage } from '../src/modules/profiles/avatar.validation.js';

describe('updateProfileSchema', () => {
  it('accepts a normal edit', () => {
    const result = updateProfileSchema.safeParse({
      fullName: 'Wanjiru Kamau',
      countryOfResidence: 'Canada',
      cityOfResidence: 'Toronto',
      bio: 'Nairobi to Toronto in 2019.',
    });
    expect(result.success).toBe(true);
  });

  it('turns an empty optional field into null', () => {
    const result = updateProfileSchema.safeParse({ bio: '   ' });
    expect(result.success && result.data.bio).toBeNull();
  });

  it('normalises the username to lower case', () => {
    const result = updateProfileSchema.safeParse({ username: 'Wanjiru_KE' });
    expect(result.success && result.data.username).toBe('wanjiru_ke');
  });

  it('rejects a username with spaces', () => {
    const result = updateProfileSchema.safeParse({ username: 'wanjiru ke' });
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields, so a role cannot be smuggled in', () => {
    const result = updateProfileSchema.safeParse({ fullName: 'Wanjiru Kamau', role: 'ADMINISTRATOR' });
    expect(result.success).toBe(false);
  });

  it('rejects a user_id field, so ownership cannot be changed', () => {
    const result = updateProfileSchema.safeParse({
      user_id: '00000000-0000-0000-0000-000000000099',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a biography longer than 500 characters', () => {
    const result = updateProfileSchema.safeParse({ bio: 'a'.repeat(501) });
    expect(result.success).toBe(false);
  });

  it('allows up to fifty interests and rejects more', () => {
    const ids = (count: number) =>
      Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
    expect(updateProfileSchema.safeParse({ interestIds: ids(50) }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ interestIds: ids(51) }).success).toBe(false);
  });
});

describe('updateInterestsSchema', () => {
  const id = '00000000-0000-4000-8000-000000000001';

  it('accepts predefined ids and custom names together', () => {
    const result = updateInterestsSchema.safeParse({
      interestIds: [id],
      customInterests: ['Salsa dancing'],
    });
    expect(result.success).toBe(true);
  });

  it('rejects too many custom interests', () => {
    const customInterests = Array.from({ length: 11 }, (_, index) => `Custom ${index}`);
    expect(updateInterestsSchema.safeParse({ interestIds: [], customInterests }).success).toBe(false);
  });

  it('rejects empty, overlong and markup custom interests', () => {
    for (const bad of [' ', 'a', 'a'.repeat(41), '<script>', 'a;b', 'a--b']) {
      expect(updateInterestsSchema.safeParse({ interestIds: [], customInterests: [bad] }).success).toBe(false);
    }
  });

  it('rejects unknown fields and a total over fifty', () => {
    expect(updateInterestsSchema.safeParse({ interestIds: [], customInterests: [], userId: id }).success).toBe(false);
    const ids = (count: number) =>
      Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
    expect(updateInterestsSchema.safeParse({ interestIds: ids(45), customInterests: ['A', 'B', 'C', 'D', 'E', 'F'] }).success).toBe(false);
  });
});

describe('updatePrivacySchema', () => {
  it('accepts a supported visibility', () => {
    expect(updatePrivacySchema.safeParse({ profileVisibility: 'MEMBERS', discoverable: false }).success).toBe(true);
  });

  it('rejects an unsupported visibility', () => {
    expect(updatePrivacySchema.safeParse({ profileVisibility: 'EVERYONE', discoverable: true }).success).toBe(false);
  });
});

describe('profile and avatar identifiers', () => {
  it('rejects a profile id that is not a uuid', () => {
    expect(profileIdSchema.safeParse({ id: 'abc' }).success).toBe(false);
  });

  it('requires an avatar path', () => {
    expect(avatarPathSchema.safeParse({ path: '' }).success).toBe(false);
  });
});

describe('uploaded avatar content', () => {
  it('accepts supported image signatures with matching content types', async () => {
    const png = new Blob(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      { type: 'image/png' },
    );
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const webp = new Blob(
      [new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])],
      { type: 'image/webp' },
    );

    await expect(isValidAvatarImage(png)).resolves.toBe(true);
    await expect(isValidAvatarImage(jpeg)).resolves.toBe(true);
    await expect(isValidAvatarImage(webp)).resolves.toBe(true);
  });

  it('accepts a valid signature when Storage returns a generic MIME type', async () => {
    const png = new Blob(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      { type: 'application/octet-stream' },
    );

    await expect(isValidAvatarImage(png)).resolves.toBe(true);
  });

  it('rejects mismatched content types, invalid signatures and oversized blobs', async () => {
    const mismatched = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: 'image/jpeg',
    });
    const invalid = new Blob(['not an image'], { type: 'image/png' });
    const oversized = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], {
      type: 'image/png',
    });

    await expect(isValidAvatarImage(mismatched)).resolves.toBe(false);
    await expect(isValidAvatarImage(invalid)).resolves.toBe(false);
    await expect(isValidAvatarImage(oversized)).resolves.toBe(false);
  });
});
