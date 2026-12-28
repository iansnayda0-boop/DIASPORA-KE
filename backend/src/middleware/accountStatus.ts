import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { createUserClient } from '../config/supabase.js';
import { AppError } from '../utils/AppError.js';

/**
 * Blocks a write for a suspended account.
 *
 * The SQL functions check the same thing, so this middleware is a clear early
 * error, not the only defence. A suspended account can still read its data.
 */
export function requireActiveAccount(): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const user = request.auth;
    if (!user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
      return;
    }

    const client = createUserClient(user.accessToken);
    client
      .rpc('is_my_account_suspended')
      .then(({ data, error }) => {
        if (error) {
          // Fail closed: if the check cannot run, do not allow the write.
          next(new AppError(503, 'ACCOUNT_CHECK_FAILED', 'Your account status could not be checked. Please try again.'));
          return;
        }
        if (data === true) {
          next(
            new AppError(
              403,
              'ACCOUNT_SUSPENDED',
              'Your account is suspended. You cannot do this now.',
            ),
          );
          return;
        }
        next();
      })
      .then(undefined, () =>
        next(new AppError(503, 'ACCOUNT_CHECK_FAILED', 'Your account status could not be checked. Please try again.')),
      );
  };
}

/** Same check, but for messaging: suspension or a messaging restriction. */
export function requireMessagePermission(): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const user = request.auth;
    if (!user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
      return;
    }

    const client = createUserClient(user.accessToken);
    client
      .rpc('is_my_messaging_restricted')
      .then(({ data, error }) => {
        if (error) {
          next(new AppError(503, 'ACCOUNT_CHECK_FAILED', 'Your account status could not be checked. Please try again.'));
          return;
        }
        if (data === true) {
          next(
            new AppError(
              403,
              'MESSAGING_RESTRICTED',
              'Your account cannot send messages at this time',
            ),
          );
          return;
        }
        next();
      })
      .then(undefined, () =>
        next(new AppError(503, 'ACCOUNT_CHECK_FAILED', 'Your account status could not be checked. Please try again.')),
      );
  };
}
