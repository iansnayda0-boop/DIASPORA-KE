import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../utils/AppError.js';

/**
 * Turns Zod issues into a small, safe list for the client:
 * { field: "email", message: "Enter a valid email address" }
 */
function toFieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return error.issues.map((issue) => ({
    field: issue.path.map(String).join('.') || 'body',
    message: issue.message,
  }));
}

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const result = schema.safeParse(request.body ?? {});
    if (!result.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Some fields are not valid. Check them and try again.',
          toFieldErrors(result.error),
        ),
      );
      return;
    }
    request.body = result.data;
    next();
  };
}

export function validateParams<T>(schema: ZodType<T>): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const result = schema.safeParse(request.params);
    if (!result.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'The address is not valid',
          toFieldErrors(result.error),
        ),
      );
      return;
    }
    request.params = result.data as Request['params'];
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'The request options are not valid',
          toFieldErrors(result.error),
        ),
      );
      return;
    }
    // Express 4 defines req.query as a getter, so the parsed values go on a
    // separate property instead of replacing it.
    request.validatedQuery = result.data;
    next();
  };
}
