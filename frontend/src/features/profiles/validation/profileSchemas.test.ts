import { describe, expect, it } from 'vitest';
import { profileFormSchema } from './profileSchemas';

const validProfile = {
  fullName: 'Wanjiru Kamau',
  username: '',
  countryOfResidence: 'Canada',
  cityOfResidence: 'Toronto',
  occupation: '',
  bio: '',
  languages: '',
  skills: '',
};

describe('profileFormSchema', () => {
  it('accepts a complete profile', () => {
    expect(profileFormSchema.safeParse(validProfile).success).toBe(true);
  });

  it('accepts an empty username', () => {
    expect(profileFormSchema.safeParse({ ...validProfile, username: '' }).success).toBe(true);
  });

  it('rejects a username with capitals after normalisation rules', () => {
    const result = profileFormSchema.safeParse({ ...validProfile, username: 'Wanjiru KE' });
    expect(result.success).toBe(false);
  });

  it('rejects a biography over 500 characters', () => {
    expect(profileFormSchema.safeParse({ ...validProfile, bio: 'a'.repeat(501) }).success).toBe(false);
  });

  it('validates profile details without interest fields', () => {
    expect(profileFormSchema.safeParse(validProfile).success).toBe(true);
    expect(profileFormSchema.safeParse({ ...validProfile, fullName: 'W' }).success).toBe(false);
  });

  it('requires a name', () => {
    expect(profileFormSchema.safeParse({ ...validProfile, fullName: ' ' }).success).toBe(false);
  });
});
