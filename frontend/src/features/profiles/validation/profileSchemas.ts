import { z } from 'zod';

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
  languages: z
    .string()
    .trim()
    .max(240, 'Keep your language list under 240 characters')
    .refine((value) => {
      const items = value.split(',').map((item) => item.trim()).filter(Boolean);
      return items.length <= 10 && items.every((item) => item.length <= 40);
    }, 'Add up to 10 languages, separated by commas'),
  skills: z
    .string()
    .trim()
    .max(500, 'Keep your skills list under 500 characters')
    .refine((value) => {
      const items = value.split(',').map((item) => item.trim()).filter(Boolean);
      return items.length <= 20 && items.every((item) => item.length <= 50);
    }, 'Add up to 20 skills, separated by commas'),
});

export type ProfileFormValues = z.infer<typeof profileFormSchema>;
