import { z } from 'zod';
import {
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from '../safety/safety.types.js';
import { MODERATION_ACTIONS } from './moderation.types.js';

export const moderationQueueQuerySchema = z.object({
  status: z.enum(REPORT_STATUSES).optional(),
  targetType: z.enum(REPORT_TARGET_TYPES).optional(),
  reason: z.enum(REPORT_REASONS).optional(),
  assigned: z.enum(['all', 'me', 'unassigned']).default('all'),
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
  sort: z.enum(['newest', 'oldest']).default('newest'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ModerationQueueQuery = z.infer<typeof moderationQueueQuerySchema>;

export const reportIdSchema = z.object({
  id: z.uuid('The report id is not valid'),
});

export const restrictionIdSchema = z.object({
  id: z.uuid('The restriction id is not valid'),
});

export const assignReportSchema = z
  .object({
    moderatorId: z.uuid('Choose a valid moderator').optional(),
  })
  .strict();

export type AssignReportInput = z.infer<typeof assignReportSchema>;

export const setReportStatusSchema = z
  .object({
    status: z.enum(REPORT_STATUSES),
  })
  .strict();

export type SetReportStatusInput = z.infer<typeof setReportStatusSchema>;

export const moderationActionSchema = z
  .object({
    actionType: z.enum(MODERATION_ACTIONS),
    reason: z.string().trim().min(3, 'Give a reason for the action').max(1000),
    internalNote: z.string().trim().max(2000).optional(),
    expiresAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export type ModerationActionInput = z.infer<typeof moderationActionSchema>;

export const moderationNoteSchema = z
  .object({
    note: z.string().trim().min(1, 'Write a note before you save').max(2000),
  })
  .strict();

export type ModerationNoteInput = z.infer<typeof moderationNoteSchema>;

export const moderationEventParamsSchema = z.object({
  id: z.uuid('The event id is not valid'),
});

export const moderationEventVisibilitySchema = z
  .object({
    reason: z.string().trim().min(3, 'Give a reason for the action').max(500),
  })
  .strict();

export type ModerationEventVisibilityInput = z.infer<typeof moderationEventVisibilitySchema>;

export const moderationActionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(200).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ModerationActionsQuery = z.infer<typeof moderationActionsQuerySchema>;
