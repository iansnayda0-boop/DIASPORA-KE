import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAuthClient, createUserClient } from '../config/supabase.js';
import { AppError } from '../utils/AppError.js';
import { APP_ROLES, type AppRole, type AuthenticatedUser } from '../types/auth.js';

/**
 * Reads "Authorization: Bearer <access token>", verifies the token with the
 * Supabase Auth server, and attaches the trusted user to the request.
 *
 * The identity is never taken from the request body or query string. The role
 * is read from the database through the user's own token, so Row-Level Security
 * applies to that read as well.
 */

interface LoadedUser {
  user: AuthenticatedUser;
  client: SupabaseClient;
}

function readBearerToken(request: Request): string {
  const header = request.headers.authorization;
  if (!header) {
    throw new AppError(401, 'MISSING_TOKEN', 'An access token is required');
  }
  const [scheme, ...rest] = header.trim().split(/\s+/);
  const token = rest.join(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    throw new AppError(401, 'MALFORMED_TOKEN', 'The Authorization header must use the Bearer scheme');
  }
  // A Supabase access token is a JWT: three dot-separated parts.
  if (token.split('.').length !== 3) {
    throw new AppError(401, 'MALFORMED_TOKEN', 'The access token is not a valid token');
  }
  return token;
}

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value);
}

async function loadUser(token: string): Promise<LoadedUser> {
  const { data, error } = await getAuthClient().auth.getUser(token);
  if (error || !data.user) {
    throw new AppError(401, 'INVALID_TOKEN', 'Your session is not valid. Please log in again.');
  }

  const client = createUserClient(token);

  // A missing role is not fatal here; authorize() denies such users.
  let role: AppRole | null = null;
  const roleResult = await client
    .from('user_roles')
    .select('role')
    .eq('user_id', data.user.id)
    .maybeSingle();

  if (!roleResult.error && roleResult.data && isAppRole(roleResult.data.role)) {
    role = roleResult.data.role;
  }

  let rbacRole: string | null = null;
  let rbacRoleName: string | null = null;
  let permissions: string[] = [];
  let accountStatus: AuthenticatedUser['accountStatus'] = 'UNKNOWN';
  let accountRestriction: AuthenticatedUser['accountRestriction'] = null;
  const contextResult = await client.rpc('get_my_rbac_context');
  if (contextResult.error) {
    console.error('[auth] could not load authorization context', { code: contextResult.error.code });
    throw new AppError(
      503,
      'AUTHORIZATION_UNAVAILABLE',
      'Account permissions could not be verified. Please try again.',
    );
  }
  if (!contextResult.data || typeof contextResult.data !== 'object') {
    throw new AppError(503, 'AUTHORIZATION_UNAVAILABLE', 'Account permissions could not be verified. Please try again.');
  }

  const context = contextResult.data as {
    role?: unknown;
    roleName?: unknown;
    permissions?: unknown;
    accountStatus?: unknown;
    restriction?: unknown;
  };
  if (
    !Array.isArray(context.permissions) ||
    !context.permissions.every((permission) => typeof permission === 'string') ||
    (context.accountStatus !== 'ACTIVE' && context.accountStatus !== 'SUSPENDED')
  ) {
    throw new AppError(503, 'AUTHORIZATION_UNAVAILABLE', 'Account permissions could not be verified. Please try again.');
  }
  if (typeof context.role === 'string') rbacRole = context.role;
  if (typeof context.roleName === 'string') rbacRoleName = context.roleName;
  permissions = context.permissions;
  accountStatus = context.accountStatus;
  if (
    context.restriction &&
    typeof context.restriction === 'object' &&
    'reason' in context.restriction &&
    typeof context.restriction.reason === 'string'
  ) {
    const restriction = context.restriction as { reason: string; expiresAt?: unknown };
    accountRestriction = {
      reason: restriction.reason,
      expiresAt: typeof restriction.expiresAt === 'string' ? restriction.expiresAt : null,
    };
  }

  return {
    client,
    user: {
      id: data.user.id,
      email: data.user.email ?? null,
      emailVerified: Boolean(data.user.email_confirmed_at ?? data.user.confirmed_at),
      role,
      rbacRole,
      rbacRoleName,
      permissions,
      accountStatus,
      accountRestriction,
      accessToken: token,
    },
  };
}

/** Verifies the token and attaches req.auth. Use it on every protected route. */
export function authenticate(): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const token = readBearerToken(request);
    loadUser(token)
      .then(({ user }) => {
        const path = `${request.baseUrl}${request.path}`;
        const suspendedReadAllowed =
          request.method === 'GET' &&
          (path.endsWith('/auth/me') ||
            path.endsWith('/auth/status') ||
            path.endsWith('/profiles/me'));
        if (user.accountStatus === 'SUSPENDED' && !suspendedReadAllowed) {
          next(new AppError(
            403,
            'ACCOUNT_SUSPENDED',
            'Your account is suspended. Only account information and recovery are available.',
          ));
          return;
        }
        request.auth = user;
        next();
      })
      .catch(next);
  };
}

/** Verified email is required for actions that touch personal data. */
export function requireVerifiedEmail(): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
      return;
    }
    if (!request.auth.emailVerified) {
      next(
        new AppError(
          403,
          'EMAIL_NOT_VERIFIED',
          'Please verify your email address before you continue',
        ),
      );
      return;
    }
    next();
  };
}
