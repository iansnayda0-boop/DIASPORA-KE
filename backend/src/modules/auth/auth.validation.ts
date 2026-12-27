import { z } from 'zod';

export const resendVerificationSchema = z
  .object({
    email: z.email('Enter a valid email address').trim().toLowerCase(),
  })
  .strict();

export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
