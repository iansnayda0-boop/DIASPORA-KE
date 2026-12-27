import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

/** Password policy. Supabase stores bcrypt hashes, which stop at 72 bytes. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Use no more than ${PASSWORD_MAX_LENGTH} characters`)
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number');

const emailField = z.string().trim().min(1, 'Enter your email address').pipe(z.email('Enter a valid email address'));

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Enter your password'),
});

export type LoginValues = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(100, 'Keep your name under 100 characters'),
    email: emailField,
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Repeat your password'),
    countryOfResidence: z.string().trim().min(2, 'Enter your country of residence').max(60),
    cityOfResidence: z.string().trim().min(2, 'Enter your city of residence').max(80),
    acceptTerms: z.boolean().refine((value) => value, 'You must accept the terms and conditions'),
    acceptPrivacy: z.boolean().refine((value) => value, 'You must accept the privacy policy'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The two passwords do not match',
  });

export type RegisterValues = z.infer<typeof registerSchema>;

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Repeat your new password'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The two passwords do not match',
  });

export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export interface PasswordCheck {
  label: string;
  met: boolean;
}

export function passwordChecks(password: string): PasswordCheck[] {
  return [
    { label: `At least ${PASSWORD_MIN_LENGTH} characters`, met: password.length >= PASSWORD_MIN_LENGTH },
    { label: 'One letter', met: /[A-Za-z]/.test(password) },
    { label: 'One number', met: /[0-9]/.test(password) },
    { label: 'One symbol (recommended)', met: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function passwordStrength(password: string): { score: number; label: string } {
  const score = passwordChecks(password).filter((check) => check.met).length;
  if (password.length === 0) return { score: 0, label: 'Enter a password' };
  if (score <= 2) return { score, label: 'Weak password' };
  if (score === 3) return { score, label: 'Fair password' };
  return { score, label: 'Strong password' };
}
