import { z } from 'zod';
import { REPORT_REASONS, REPORT_TARGET_TYPES } from './safety.types.js';

export const blockUserSchema = z
  .object({
    blockedId: z.uuid('Choose a valid member'),
    reason: z.string().trim().max(500, 'The reason can hold at most 500 characters').optional(),
  })
  .strict();

export type BlockUserInput = z.infer<typeof blockUserSchema>;

export const blockedUserIdSchema = z.object({
  userId: z.uuid('The member id is not valid'),
});

export const blockListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(200).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type BlockListQuery = z.infer<typeof blockListQuerySchema>;

export const submitReportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGET_TYPES),
    targetId: z.uuid('Choose valid content to report'),
    reason: z.enum(REPORT_REASONS),
    description: z
      .string()
      .trim()
      .max(2000, 'The description can hold at most 2000 characters')
      .optional(),
  })
  .strict()
  .refine(
    (value) => value.reason !== 'OTHER' || (value.description?.trim().length ?? 0) >= 10,
    { path: ['description'], message: 'Describe the problem in at least 10 characters' },
  );

export type SubmitReportInput = z.infer<typeof submitReportSchema>;

export const myReportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(200).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type MyReportsQuery = z.infer<typeof myReportsQuerySchema>;
