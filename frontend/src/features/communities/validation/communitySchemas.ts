import { z } from 'zod';

export const communityFormSchema = z.object({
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
  country: z.string().trim().min(2, 'Enter the country').max(60),
  city: z.string().trim().min(2, 'Enter the city').max(80),
  category: z.string().min(1, 'Choose a category'),
  visibility: z.enum(['PUBLIC', 'PRIVATE']),
  joinPolicy: z.enum(['OPEN', 'APPROVAL']),
});

export type CommunityFormValues = z.infer<typeof communityFormSchema>;
