import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import { success } from '../../utils/apiResponse.js';
import * as adminService from './admin.service.js';
import type {
  AccountStatusInput,
  AdminProfileUpdateInput,
  AssignRoleInput,
  DeactivateUserInput,
  ReorderCommunityCategoriesInput,
  SaveCommunityCategoryInput,
  SaveCommunitySubcategoryInput,
  SaveEventCategoryInput,
  UpdateCommunityCategoryInput,
  UpdateEventCategoryInput,
  SavePermissionInput,
  SaveRoleInput,
  SetRolePermissionsInput,
  UpdateRoleInput,
} from './admin.validation.js';
import type { UserDirectoryQuery } from './admin.types.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function param<T extends string>(request: Request, key: T): string {
  return (request.params as Record<T, string>)[key];
}

function query<T>(request: Request): T {
  return request.validatedQuery as T;
}

export const listUsers = asyncHandler(async (request: Request, response: Response) => {
  const result = await adminService.listUsers(currentUser(request), query<UserDirectoryQuery>(request));
  response.json(success(result, 'User directory'));
});

export const getUserDetail = asyncHandler(async (request: Request, response: Response) => {
  const detail = await adminService.getUserDetail(currentUser(request), param(request, 'id'));
  response.json(success(detail, 'User details'));
});

export const deactivateUser = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as DeactivateUserInput;
  const result = await adminService.deactivateUser(
    currentUser(request),
    param(request, 'id'),
    input.reason,
  );
  response.json(success(result, 'Account deactivated'));
});

export const listRoles = asyncHandler(async (request: Request, response: Response) => {
  response.json(success(await adminService.listRoles(currentUser(request)), 'Roles and permissions'));
});

export const assignRole = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as AssignRoleInput;
  const result = await adminService.assignRole(
    currentUser(request),
    param(request, 'id'),
    input.roleSlug,
    input.reason,
    input.expiresAt ?? null,
  );
  response.json(success(result, 'User role updated'));
});

export const setAccountStatus = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as AccountStatusInput;
  const result = await adminService.setAccountStatus(currentUser(request), param(request, 'id'), input);
  response.json(success(result, 'Account status updated'));
});

export const updateProfile = asyncHandler(async (request: Request, response: Response) => {
  await adminService.updateProfile(
    currentUser(request),
    param(request, 'id'),
    request.body as AdminProfileUpdateInput,
  );
  response.json(success(null, 'User profile updated'));
});

export const getRoleHistory = asyncHandler(async (request: Request, response: Response) => {
  const history = await adminService.getRoleHistory(currentUser(request), param(request, 'id'));
  response.json(success(history, 'Role assignment history'));
});

export const createRole = asyncHandler(async (request: Request, response: Response) => {
  const result = await adminService.saveRole(
    currentUser(request),
    (request.body as SaveRoleInput).slug,
    request.body as SaveRoleInput,
    true,
  );
  response.status(201).json(success(result, 'Role created'));
});

export const updateRole = asyncHandler(async (request: Request, response: Response) => {
  const result = await adminService.saveRole(
    currentUser(request),
    param(request, 'slug'),
    request.body as UpdateRoleInput,
    false,
  );
  response.json(success(result, 'Role updated'));
});

export const savePermission = asyncHandler(async (request: Request, response: Response) => {
  const result = await adminService.savePermission(currentUser(request), request.body as SavePermissionInput);
  response.status(201).json(success(result, 'Permission saved'));
});

export const deleteRole = asyncHandler(async (request: Request, response: Response) => {
  await adminService.deleteRole(currentUser(request), param(request, 'slug'));
  response.json(success(null, 'Role deleted'));
});

export const setRolePermissions = asyncHandler(async (request: Request, response: Response) => {
  await adminService.setRolePermissions(
    currentUser(request),
    param(request, 'slug'),
    request.body as SetRolePermissionsInput,
  );
  response.json(success(null, 'Role permissions updated'));
});

export const listAudit = asyncHandler(async (request: Request, response: Response) => {
  const { page, limit } = query<{ page: number; limit: number }>(request);
  const items = await adminService.listAudit(currentUser(request), page, limit);
  response.json(success(items, 'Audit log'));
});

export const getOverview = asyncHandler(async (request: Request, response: Response) => {
  const overview = await adminService.getOverview(currentUser(request));
  response.json(success(overview, 'Administration overview'));
});

export const listRestrictions = asyncHandler(async (request: Request, response: Response) => {
  const restrictions = await adminService.listRestrictions(currentUser(request));
  response.json(success(restrictions, 'Active account restrictions'));
});

export const listEventCategories = asyncHandler(async (request: Request, response: Response) => {
  const result = await adminService.listEventCategories(currentUser(request));
  response.json(success(result, 'Event categories'));
});

export const createEventCategory = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SaveEventCategoryInput & { slug: string };
  const result = await adminService.saveEventCategory(currentUser(request), input.slug, input, true);
  response.status(201).json(success(result, 'Event category created'));
});

export const updateEventCategory = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as UpdateEventCategoryInput;
  const slug = (request.params as { slug: string }).slug;
  const result = await adminService.saveEventCategory(currentUser(request), slug, input, false);
  response.json(success(result, 'Event category updated'));
});

export const setEventFeatured = asyncHandler(async (request: Request, response: Response) => {
  const { id } = request.params as { id: string };
  const { featured } = request.body as { featured: boolean };
  const result = await adminService.setEventFeatured(currentUser(request), id, featured);
  response.json(success(result, 'Event feature setting updated'));
});

export const listCommunityCategories = asyncHandler(async (request: Request, response: Response) => {
  const result = await adminService.listCommunityCategories(currentUser(request));
  response.json(success(result, 'Community categories'));
});

export const createCommunityCategory = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SaveCommunityCategoryInput;
  const result = await adminService.saveCommunityCategory(currentUser(request), input, true);
  response.status(201).json(success(result, 'Community category created'));
});

export const updateCommunityCategory = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as UpdateCommunityCategoryInput;
  const slug = param(request, 'slug');
  const result = await adminService.updateCommunityCategory(currentUser(request), {
    slug,
    name: input.name,
    description: input.description ?? '',
    icon: input.icon,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
  });
  response.json(success(result, 'Community category updated'));
});

export const createCommunitySubcategory = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SaveCommunitySubcategoryInput;
  const categorySlug = param(request, 'slug');
  const result = await adminService.saveCommunitySubcategory(currentUser(request), input, true, categorySlug);
  response.status(201).json(success(result, 'Community subcategory created'));
});

export const updateCommunitySubcategory = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SaveCommunitySubcategoryInput;
  const id = param(request, 'id');
  const result = await adminService.updateCommunitySubcategory(currentUser(request), input, id);
  response.json(success(result, 'Community subcategory updated'));
});

export const reorderCommunityCategories = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as ReorderCommunityCategoriesInput;
  await adminService.reorderCommunityCategories(currentUser(request), input.slugs);
  response.json(success(null, 'Community categories reordered'));
});
