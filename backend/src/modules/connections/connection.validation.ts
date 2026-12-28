import { z } from 'zod';

export const sendConnectionRequestSchema = z
  .object({
    recipientId: z.uuid('Choose a valid member'),
  })
  .strict();

export type SendConnectionRequestInput = z.infer<typeof sendConnectionRequestSchema>;

export const connectionIdSchema = z.object({
  id: z.uuid('The request id is not valid'),
});

export const connectionUserIdSchema = z.object({
  userId: z.uuid('The member id is not valid'),
});

export const connectionListQuerySchema = z.object({
  box: z.enum(['all', 'received', 'sent']).default('all'),
  status: z.enum(['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'REMOVED']).optional(),
  q: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      const cleaned = value.replace(/[(),%_*]/g, ' ').trim();
      return cleaned.length === 0 ? undefined : cleaned;
    }),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ConnectionListQuery = z.infer<typeof connectionListQuerySchema>;

export const connectionSuggestionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export type ConnectionSuggestionsQuery = z.infer<typeof connectionSuggestionsQuerySchema>;
