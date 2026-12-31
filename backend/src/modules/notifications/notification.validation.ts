import { z } from 'zod';
import { NOTIFICATION_CATEGORIES } from './notification.types.js';

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unread: z.enum(['true', 'false']).optional(),
  category: z.enum(NOTIFICATION_CATEGORIES).optional(),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

export const notificationIdSchema = z.object({
  id: z.uuid('The notification id is not valid'),
});

export type NotificationIdParams = z.infer<typeof notificationIdSchema>;

export const notificationPreferencesUpdateSchema = z
  .object({
    inAppEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    connections: z.boolean().optional(),
    communities: z.boolean().optional(),
    events: z.boolean().optional(),
    messages: z.boolean().optional(),
    statuses: z.boolean().optional(),
    moderation: z.boolean().optional(),
    system: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'Choose at least one preference to change',
  });

export type NotificationPreferencesUpdateInput = z.infer<typeof notificationPreferencesUpdateSchema>;
