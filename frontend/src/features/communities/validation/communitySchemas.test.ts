import { describe, expect, it } from 'vitest';
import { communityFormSchema } from './communitySchemas';

const valid = {
  name: 'Kenyans in Germany',
  description: 'A community for Kenyans who live and work in Germany.',
  country: 'Germany',
  city: 'Berlin',
  category: 'social-cultural',
  visibility: 'PUBLIC',
  joinPolicy: 'APPROVAL',
} as const;

describe('communityFormSchema', () => {
  it('accepts a complete form', () => {
    expect(communityFormSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects a name that is too short', () => {
    const result = communityFormSchema.safeParse({ ...valid, name: 'KE' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('at least 3');
    }
  });

  it('rejects a description that is too short', () => {
    expect(communityFormSchema.safeParse({ ...valid, description: 'Short' }).success).toBe(false);
  });

  it('rejects a missing category', () => {
    expect(communityFormSchema.safeParse({ ...valid, category: '' }).success).toBe(false);
  });

  it('rejects an unknown visibility', () => {
    expect(
      communityFormSchema.safeParse({ ...valid, visibility: 'SECRET' }).success,
    ).toBe(false);
  });

  it('rejects missing country and city values', () => {
    expect(communityFormSchema.safeParse({ ...valid, country: '' }).success).toBe(false);
    expect(communityFormSchema.safeParse({ ...valid, city: '' }).success).toBe(false);
  });
});
