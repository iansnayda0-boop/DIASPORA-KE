import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorizePermission } from '../../middleware/authorize.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  accountStatusSchema,
  adminProfileUpdateSchema,
  adminEventParamsSchema,
  adminUserParamsSchema,
  assignRoleSchema,
  communityCategorySlugParamsSchema,
  communitySubcategoryIdParamsSchema,
  deactivateUserSchema,
  eventCategorySlugParamsSchema,
  paginationQuerySchema,
  reorderCommunityCategoriesSchema,
  saveEventCategorySchema,
  setEventFeaturedSchema,
  roleParamsSchema,
  saveCommunityCategorySchema,
  saveCommunitySubcategorySchema,
  savePermissionSchema,
  saveRoleSchema,
  setRolePermissionsSchema,
  updateCommunityCategorySchema,
  updateEventCategorySchema,
  updateRoleSchema,
  userDirectoryQuerySchema,
} from './admin.validation.js';
import {
  assignRole,
  createCommunityCategory,
  createCommunitySubcategory,
  createEventCategory,
  createRole,
  deactivateUser,
  deleteRole,
  getOverview,
  getRoleHistory,
  getUserDetail,
  listCommunityCategories,
  listEventCategories,
  listAudit,
  reorderCommunityCategories,
  listRestrictions,
  listRoles,
  listUsers,
  savePermission,
  setAccountStatus,
  setEventFeatured,
  updateCommunityCategory,
  updateCommunitySubcategory,
  updateEventCategory,
  updateProfile,
  setRolePermissions,
  updateRole,
} from './admin.controller.js';

export const adminRouter = Router();

adminRouter.use(authenticate());
adminRouter.get('/overview', authorizePermission('users.view'), getOverview);
adminRouter.get('/users', authorizePermission('users.view'), validateQuery(userDirectoryQuerySchema), listUsers);
adminRouter.get(
  '/users/:id',
  authorizePermission('users.view'),
  validateParams(adminUserParamsSchema),
  getUserDetail,
);
adminRouter.delete(
  '/users/:id',
  authorizePermission('users.delete'),
  validateParams(adminUserParamsSchema),
  validateBody(deactivateUserSchema),
  deactivateUser,
);
adminRouter.get(
  '/users/:id/role-history',
  authorizePermission('roles.view'),
  validateParams(adminUserParamsSchema),
  getRoleHistory,
);
adminRouter.post(
  '/users/:id/role',
  authorizePermission('roles.assign'),
  validateParams(adminUserParamsSchema),
  validateBody(assignRoleSchema),
  assignRole,
);
adminRouter.patch(
  '/users/:id/status',
  authorizePermission('users.suspend'),
  validateParams(adminUserParamsSchema),
  validateBody(accountStatusSchema),
  setAccountStatus,
);
adminRouter.patch(
  '/users/:id/profile',
  authorizePermission('users.edit'),
  validateParams(adminUserParamsSchema),
  validateBody(adminProfileUpdateSchema),
  updateProfile,
);

adminRouter.get('/restrictions', authorizePermission('users.suspend'), listRestrictions);

adminRouter.get('/roles', authorizePermission('roles.view'), listRoles);
adminRouter.post('/roles', authorizePermission('roles.create'), validateBody(saveRoleSchema), createRole);
adminRouter.patch(
  '/roles/:slug',
  authorizePermission('roles.edit'),
  validateParams(roleParamsSchema),
  validateBody(updateRoleSchema),
  updateRole,
);
adminRouter.delete(
  '/roles/:slug',
  authorizePermission('roles.delete'),
  validateParams(roleParamsSchema),
  deleteRole,
);
adminRouter.put(
  '/roles/:slug/permissions',
  authorizePermission('permissions.manage'),
  validateParams(roleParamsSchema),
  validateBody(setRolePermissionsSchema),
  setRolePermissions,
);
adminRouter.post(
  '/permissions',
  authorizePermission('permissions.manage'),
  validateBody(savePermissionSchema),
  savePermission,
);
adminRouter.get(
  '/audit',
  authorizePermission('audit.view'),
  validateQuery(paginationQuerySchema),
  listAudit,
);

adminRouter.get(
  '/community-categories',
  authorizePermission('communities.categories'),
  listCommunityCategories,
);
adminRouter.post(
  '/community-categories',
  authorizePermission('communities.categories'),
  validateBody(saveCommunityCategorySchema),
  createCommunityCategory,
);
adminRouter.patch(
  '/community-categories/:slug',
  authorizePermission('communities.categories'),
  validateParams(communityCategorySlugParamsSchema),
  validateBody(updateCommunityCategorySchema),
  updateCommunityCategory,
);
adminRouter.post(
  '/community-categories/:slug/subcategories',
  authorizePermission('communities.categories'),
  validateParams(communityCategorySlugParamsSchema),
  validateBody(saveCommunitySubcategorySchema),
  createCommunitySubcategory,
);
adminRouter.patch(
  '/community-subcategories/:id',
  authorizePermission('communities.categories'),
  validateParams(communitySubcategoryIdParamsSchema),
  validateBody(saveCommunitySubcategorySchema),
  updateCommunitySubcategory,
);
adminRouter.post(
  '/community-categories/reorder',
  authorizePermission('communities.categories'),
  validateBody(reorderCommunityCategoriesSchema),
  reorderCommunityCategories,
);

adminRouter.get(
  '/event-categories',
  authorizePermission('events.manage'),
  listEventCategories,
);
adminRouter.post(
  '/event-categories',
  authorizePermission('events.manage'),
  validateBody(saveEventCategorySchema),
  createEventCategory,
);
adminRouter.patch(
  '/event-categories/:slug',
  authorizePermission('events.manage'),
  validateParams(eventCategorySlugParamsSchema),
  validateBody(updateEventCategorySchema),
  updateEventCategory,
);
adminRouter.patch(
  '/events/:id/featured',
  authorizePermission('events.manage'),
  validateParams(adminEventParamsSchema),
  validateBody(setEventFeaturedSchema),
  setEventFeatured,
);
