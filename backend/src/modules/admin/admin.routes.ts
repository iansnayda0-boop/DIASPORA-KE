import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorizePermission } from '../../middleware/authorize.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  accountStatusSchema,
  adminProfileUpdateSchema,
  adminUserParamsSchema,
  assignRoleSchema,
  paginationQuerySchema,
  roleParamsSchema,
  savePermissionSchema,
  saveRoleSchema,
  setRolePermissionsSchema,
  updateRoleSchema,
  userDirectoryQuerySchema,
} from './admin.validation.js';
import {
  assignRole,
  createRole,
  deleteRole,
  getOverview,
  getRoleHistory,
  listAudit,
  listRestrictions,
  listRoles,
  listUsers,
  savePermission,
  setAccountStatus,
  updateProfile,
  setRolePermissions,
  updateRole,
} from './admin.controller.js';

export const adminRouter = Router();

adminRouter.use(authenticate());
adminRouter.get('/overview', authorizePermission('users.view'), getOverview);
adminRouter.get('/users', authorizePermission('users.view'), validateQuery(userDirectoryQuerySchema), listUsers);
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
