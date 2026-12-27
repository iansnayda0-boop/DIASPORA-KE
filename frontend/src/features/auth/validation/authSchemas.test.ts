import { describe, expect, it } from 'vitest';
import {
  loginSchema,
  passwordChecks,
  passwordStrength,
  registerSchema,
  resetPasswordSchema,
} from './authSchemas';

const validRegistration = {
  fullName: 'Wanjiru Kamau',
  email: 'wanjiru@example.com',
  password: 'Nairobi2026!',
  confirmPassword: 'Nairobi2026!',
  countryOfResidence: 'Canada',
  cityOfResidence: 'Toronto',
  acceptTerms: true,
  acceptPrivacy: true,
};

describe('registerSchema', () => {
  it('accepts a complete registration', () => {
    expect(registerSchema.safeParse(validRegistration).success).toBe(true);
  });

  it('rejects a short password', () => {
    const result = registerSchema.safeParse({ ...validRegistration, password: 'short1', confirmPassword: 'short1' });
    expect(result.success).toBe(false);
  });

  it('rejects a password without a number', () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      password: 'onlyletters',
      confirmPassword: 'onlyletters',
    });
    expect(result.success).toBe(false);
  });

  it('rejects two different passwords', () => {
    const result = registerSchema.safeParse({ ...validRegistration, confirmPassword: 'Different2026!' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'confirmPassword')).toBe(true);
    }
  });

  it('rejects an invalid email', () => {
    expect(registerSchema.safeParse({ ...validRegistration, email: 'not-an-email' }).success).toBe(false);
  });

  it('requires the terms and the privacy policy', () => {
    expect(registerSchema.safeParse({ ...validRegistration, acceptTerms: false }).success).toBe(false);
    expect(registerSchema.safeParse({ ...validRegistration, acceptPrivacy: false }).success).toBe(false);
  });

  it('requires a country and a city', () => {
    expect(registerSchema.safeParse({ ...validRegistration, countryOfResidence: '' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...validRegistration, cityOfResidence: '' }).success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts a valid pair', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
  });

  it('rejects an empty password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });
});

describe('resetPasswordSchema', () => {
  it('requires matching passwords', () => {
    expect(resetPasswordSchema.safeParse({ password: 'Nairobi2026!', confirmPassword: 'Nairobi2026!' }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ password: 'Nairobi2026!', confirmPassword: 'Other2026!' }).success).toBe(false);
  });
});

describe('password feedback', () => {
  it('lists which rules are met', () => {
    const checks = passwordChecks('Nairobi2026!');
    expect(checks.every((check) => check.met)).toBe(true);
  });

  it('labels a weak password', () => {
    expect(passwordStrength('abc').label).toBe('Weak password');
  });

  it('labels a strong password', () => {
    expect(passwordStrength('Nairobi2026!').label).toBe('Strong password');
  });
});
