import { describe, expect, it } from 'vitest';
import {
  avatarPathSchema,
  profileIdSchema,
  updatePrivacySchema,
  updateProfileSchema,
} from '../src/modules/profiles/profile.validation.js';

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

  it('rejects more than eight interests', () => {
    const interestIds = Array.from(
      { length: 9 },
      (_, index) => `00000000-0000-4000-8000-00000000000${index}`,
    );
    const result = updateProfileSchema.safeParse({ interestIds });
    expect(result.success).toBe(false);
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
