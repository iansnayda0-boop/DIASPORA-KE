import { z } from 'zod';
import type { UserDirectoryQuery } from './admin.types.js';

const roleSlug = z.string().trim().regex(/^[a-z][a-z0-9_]{1,39}$/);

export const userDirectoryQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: roleSlug.optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  verification: z
    .enum(['member_verified', 'member_unverified', 'email_verified', 'email_unverified'])
    .optional(),
  sort: z.enum(['newest', 'oldest', 'name_asc', 'name_desc']).default('newest'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}) satisfies z.ZodType<UserDirectoryQuery>;

export const deactivateUserSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export type DeactivateUserInput = z.infer<typeof deactivateUserSchema>;

export const adminUserParamsSchema = z.object({ id: z.uuid() });

export const assignRoleSchema = z.object({
  roleSlug,
  reason: z.string().trim().min(3).max(500),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
}).strict();

export const accountStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
  reason: z.string().trim().min(3).max(500).optional(),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
}).strict().refine(
  (value) => value.status !== 'SUSPENDED' || Boolean(value.reason),
  { message: 'A reason is required to suspend an account', path: ['reason'] },
);

export const adminProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100).nullable(),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/).nullable(),
  country: z.string().trim().min(2).max(60).nullable(),
  city: z.string().trim().min(2).max(80).nullable(),
  bio: z.string().trim().max(500).nullable(),
  occupation: z.string().trim().max(100).nullable(),
}).strict();

export const roleParamsSchema = z.object({ slug: roleSlug });

export const saveRoleSchema = z.object({
  slug: roleSlug,
  displayName: z.string().trim().min(2).max(80),
  description: z.string().max(500).default(''),
  isActive: z.boolean().default(true),
}).strict();

export const updateRoleSchema = saveRoleSchema.omit({ slug: true });

export const setRolePermissionsSchema = z.object({
  permissionSlugs: z.array(z.string().trim().min(3).max(100)).max(100),
}).strict();

export const savePermissionSchema = z.object({
  slug: z.string().trim().regex(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
  displayName: z.string().trim().min(2).max(80),
  description: z.string().max(500).default(''),
  module: z.string().trim().regex(/^[a-z][a-z0-9_]*$/),
}).strict();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type AssignRoleInput = z.infer<typeof assignRoleSchema>;
export type AccountStatusInput = z.infer<typeof accountStatusSchema>;
export type AdminProfileUpdateInput = z.infer<typeof adminProfileUpdateSchema>;
export type SaveRoleInput = z.infer<typeof saveRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type SetRolePermissionsInput = z.infer<typeof setRolePermissionsSchema>;
export type SavePermissionInput = z.infer<typeof savePermissionSchema>;

export const communityCategorySlugParamsSchema = z.object({ slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/) });
export const communitySubcategoryIdParamsSchema = z.object({ id: z.uuid() });

export const saveCommunityCategorySchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).default(''),
  icon: z.string().trim().min(1).max(40),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
}).strict();

export const saveCommunitySubcategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().regex(/^[a-z0-9-]{2,50}$/),
  description: z.string().trim().max(400).default(''),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
}).strict();

export const reorderCommunityCategoriesSchema = z.object({
  slugs: z.array(z.string().trim().regex(/^[a-z0-9-]{2,40}$/)).min(1).max(100),
}).strict();

export const saveEventCategorySchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
}).strict();
export type SaveEventCategoryInput = z.infer<typeof saveEventCategorySchema>;
export const updateEventCategorySchema = saveEventCategorySchema.omit({ slug: true });
export type UpdateEventCategoryInput = z.infer<typeof updateEventCategorySchema>;
export const eventCategorySlugParamsSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/),
});
export const adminEventParamsSchema = z.object({ id: z.uuid('The event id is not valid') });
export const setEventFeaturedSchema = z.object({ featured: z.boolean() }).strict();

export type SaveCommunityCategoryInput = z.infer<typeof saveCommunityCategorySchema>;
export const updateCommunityCategorySchema = saveCommunityCategorySchema.omit({ slug: true });
export type UpdateCommunityCategoryInput = z.infer<typeof updateCommunityCategorySchema>;
export type SaveCommunitySubcategoryInput = z.infer<typeof saveCommunitySubcategorySchema>;
export type ReorderCommunityCategoriesInput = z.infer<typeof reorderCommunityCategoriesSchema>;
