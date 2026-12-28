import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../utils/AppError.js';
import type { AppRole } from '../types/auth.js';

/**
 * Role checks. Order matters: it mirrors the Phase 2 role model, and a higher
 * role includes the permissions of every lower role.
 */
const ROLE_RANK: Record<AppRole, number> = {
  VISITOR: 0,
  DIASPORA_MEMBER: 1,
  COMMUNITY_ORGANISER: 2,
  MODERATOR: 3,
  ADMINISTRATOR: 4,
};

/** Allows the request only when the user holds one of the listed roles. */
export function authorize(...allowedRoles: AppRole[]): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const user = request.auth;
    if (!user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
      return;
    }
    // No role means we cannot prove authorization: deny by default.
    if (!user.role || !allowedRoles.includes(user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this'));
      return;
    }
    next();
  };
}

/** Allows the request only when the user's role is at least `minimum`. */
export function authorizeAtLeast(minimum: AppRole): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const user = request.auth;
    if (!user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
      return;
    }
    if (!user.role || ROLE_RANK[user.role] < ROLE_RANK[minimum]) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this'));
      return;
    }
    next();
  };
}

/** Allows a request only when the database-resolved permission is present. */
export function authorizePermission(permission: string): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const user = request.auth;
    if (!user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
      return;
    }
    if (!user.permissions.includes(permission)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this'));
      return;
    }
    next();
  };
}
