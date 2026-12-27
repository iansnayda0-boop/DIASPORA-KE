import { z } from 'zod';
import { PROFILE_VISIBILITIES } from '../../types/auth.js';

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
    interestIds: z.array(z.uuid('One selected interest is not valid')).max(8).optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const updatePrivacySchema = z
  .object({
    profileVisibility: z.enum(PROFILE_VISIBILITIES, 'Choose a valid visibility'),
    discoverable: z.boolean(),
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
