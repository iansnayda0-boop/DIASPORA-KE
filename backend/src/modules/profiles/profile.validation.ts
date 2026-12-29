import { z } from 'zod';
import { PROFILE_VISIBILITIES } from '../../types/auth.js';

export const MAX_INTERESTS = 50;
export const MAX_CUSTOM_INTERESTS = 10;

/**
 * Requests are strict: unknown fields are rejected, so a client cannot smuggle
 * `role`, `user_id` or any other column into an update.
 */
const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

/** Missing field = keep the current value. Empty field = clear the value. */
function optionalText<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(emptyToNull, schema.nullable()).optional();
}

const customInterestSchema = z
  .string()
  .trim()
  .min(2, 'Enter at least 2 characters')
  .max(40, 'Keep a custom interest under 40 characters')
  .refine((value) => !/[<>]/.test(value), 'Remove < and > from the interest')
  .refine((value) => !/[;]/.test(value) && !value.includes('--'), 'Remove ; and -- from the interest')
  .refine(
    (value) => !/[\u0000-\u001f\u007f]/.test(value),
    'Remove control characters from the interest',
  );

export const updateProfileSchema = z
  .object({
    fullName: optionalText(z.string().trim().min(2, 'Enter your full name').max(100)),
    username: optionalText(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(
          /^[a-z0-9_]{3,30}$/,
          'Use 3 to 30 characters: lower-case letters, numbers or underscore',
        ),
    ),
    countryOfResidence: optionalText(z.string().trim().min(2, 'Enter your country').max(60)),
    cityOfResidence: optionalText(z.string().trim().min(2, 'Enter your city').max(80)),
    bio: optionalText(z.string().trim().max(500, 'Keep your bio under 500 characters')),
    occupation: optionalText(z.string().trim().max(100, 'Keep your occupation under 100 characters')),
    languages: z
      .array(
        z
          .string()
          .trim()
          .min(2, 'Each language needs at least 2 characters')
          .max(40, 'Keep each language under 40 characters'),
      )
      .max(10, 'Choose up to 10 languages')
      .optional(),
    skills: z
      .array(
        z
          .string()
          .trim()
          .min(2, 'Each skill needs at least 2 characters')
          .max(40, 'Keep each skill under 40 characters'),
      )
      .max(20, 'Choose up to 20 skills')
      .optional(),
    interestIds: z
      .array(z.uuid('One selected interest is not valid'))
      .max(MAX_INTERESTS, `Choose up to ${MAX_INTERESTS} interests`)
      .optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const updateInterestsSchema = z
  .object({
    interestIds: z
      .array(z.uuid('One selected interest is not valid'))
      .max(MAX_INTERESTS, `Choose up to ${MAX_INTERESTS} interests`),
    customInterests: z
      .array(customInterestSchema)
      .max(MAX_CUSTOM_INTERESTS, `You can add up to ${MAX_CUSTOM_INTERESTS} custom interests`)
      .default([]),
  })
  .strict()
  .refine(
    (value) => value.interestIds.length + value.customInterests.length <= MAX_INTERESTS,
    { message: `Choose up to ${MAX_INTERESTS} interests in total`, path: ['interestIds'] },
  );

export type UpdateInterestsInput = z.infer<typeof updateInterestsSchema>;

export const updatePrivacySchema = z
  .object({
    profileVisibility: z.enum(PROFILE_VISIBILITIES, 'Choose a valid visibility'),
    discoverable: z.boolean(),
    showCountry: z.boolean().optional(),
    showCity: z.boolean().optional(),
    showInterests: z.boolean().optional(),
    showProfessionalInfo: z.boolean().optional(),
    showActivityStatus: z.boolean().optional(),
    allowConnectionRequests: z.boolean().optional(),
    allowDirectMessages: z.boolean().optional(),
    locationDiscovery: z.boolean().optional(),
  })
  .strict();
export type UpdatePrivacyInput = z.infer<typeof updatePrivacySchema>;

export const profileIdSchema = z.object({
  id: z.uuid('The profile id is not valid'),
});

export const avatarPathSchema = z
  .object({
    path: z.string().trim().min(3, 'The image path is missing').max(300),
  })
  .strict();
export type AvatarPathInput = z.infer<typeof avatarPathSchema>;
