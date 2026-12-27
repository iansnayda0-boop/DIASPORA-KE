import { z } from 'zod';

export const MAX_INTERESTS = 8;

export const profileFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100),
  username: z.union([
    z.literal(''),
    z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9_]{3,30}$/,
        'Use 3 to 30 characters: lower-case letters, numbers or underscore',
      ),
  ]),
  countryOfResidence: z.string().trim().min(2, 'Enter your country').max(60),
  cityOfResidence: z.string().trim().min(2, 'Enter your city').max(80),
  occupation: z.string().trim().max(100, 'Keep your occupation under 100 characters'),
  bio: z.string().trim().max(500, 'Keep your bio under 500 characters'),
  interestIds: z.array(z.string()).max(MAX_INTERESTS, `Choose up to ${MAX_INTERESTS} interests`),
});

export type ProfileFormValues = z.infer<typeof profileFormSchema>;
