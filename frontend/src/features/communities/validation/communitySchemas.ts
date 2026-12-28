import { z } from 'zod';

export const communityFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Use at least 3 characters for the name')
      .max(80, 'Keep the name under 80 characters'),
    description: z
      .string()
      .trim()
      .min(10, 'Write at least 10 characters about the community')
      .max(2000, 'Keep the description under 2000 characters'),
    country: z.string().trim().min(2, 'Enter the country').max(60).optional().or(z.literal('')),
    countryCode: z.string().trim().regex(/^[A-Z]{2}$/).optional().or(z.literal('')),
    city: z.string().trim().min(2, 'Enter the city').max(80).optional().or(z.literal('')),
    isGlobal: z.boolean().optional(),
    category: z.string().min(1, 'Choose a category'),
    visibility: z.enum(['PUBLIC', 'PRIVATE']),
    joinPolicy: z.enum(['OPEN', 'APPROVAL', 'INVITE_ONLY']),
    subcategoryIds: z.array(z.string()).optional(),
    audienceIds: z.array(z.string()).optional(),
    tags: z.array(z.string()).optional(),
    audienceDescription: z.string().trim().max(500).optional(),
    guidelines: z.string().trim().max(2000).optional(),
  })
  .refine((value) => value.isGlobal || Boolean(value.country), {
    message: 'Choose a country for a location-specific community',
    path: ['country'],
  })
  .refine((value) => value.isGlobal || Boolean(value.city), {
    message: 'Enter a city for a location-specific community',
    path: ['city'],
  });

export type CommunityFormValues = z.infer<typeof communityFormSchema>;
