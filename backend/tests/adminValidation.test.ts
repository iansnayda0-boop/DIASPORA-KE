import { describe, expect, it } from 'vitest';
import {
  accountStatusSchema,
  assignRoleSchema,
  deactivateUserSchema,
  savePermissionSchema,
  saveRoleSchema,
  setRolePermissionsSchema,
  userDirectoryQuerySchema,
} from '../src/modules/admin/admin.validation.js';

describe('admin input validation', () => {
  it('bounds user-directory filters and pagination', () => {
    expect(userDirectoryQuerySchema.parse({ page: '2', limit: '25' })).toMatchObject({
      page: 2,
      limit: 25,
      sort: 'newest',
    });
    expect(userDirectoryQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(userDirectoryQuerySchema.safeParse({ status: 'ANY' }).success).toBe(false);
    expect(userDirectoryQuerySchema.safeParse({ verification: 'member_verified' }).success).toBe(true);
    expect(userDirectoryQuerySchema.safeParse({ verification: 'anything' }).success).toBe(false);
  });

  it('requires a bounded reason for account deactivation', () => {
    expect(deactivateUserSchema.safeParse({ reason: 'Member left the platform' }).success).toBe(true);
    expect(deactivateUserSchema.safeParse({ reason: 'x' }).success).toBe(false);
    expect(deactivateUserSchema.safeParse({ reason: 'Valid reason', userId: 'x' }).success).toBe(false);
  });

  it('requires a reason for role changes', () => {
    expect(assignRoleSchema.safeParse({ roleSlug: 'admin', reason: 'Promotion' }).success).toBe(true);
    expect(assignRoleSchema.safeParse({ roleSlug: 'super_admin', reason: 'x' }).success).toBe(false);
  });

  it('requires a reason to suspend and accepts reactivation without one', () => {
    expect(accountStatusSchema.safeParse({ status: 'SUSPENDED' }).success).toBe(false);
    expect(accountStatusSchema.safeParse({ status: 'SUSPENDED', reason: 'Policy breach' }).success).toBe(true);
    expect(accountStatusSchema.safeParse({ status: 'ACTIVE' }).success).toBe(true);
  });

  it('validates role slugs and bounded permission lists', () => {
    expect(saveRoleSchema.safeParse({
      slug: 'community_helper',
      displayName: 'Community helper',
    }).success).toBe(true);
    expect(saveRoleSchema.safeParse({
      slug: 'Super Admin',
      displayName: 'Invalid',
    }).success).toBe(false);
    expect(setRolePermissionsSchema.safeParse({ permissionSlugs: ['users.view'] }).success).toBe(true);
    expect(savePermissionSchema.safeParse({
      slug: 'events.review',
      displayName: 'Review events',
      module: 'events',
    }).success).toBe(true);
  });
});
