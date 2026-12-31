import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorBody } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { config } from '../config/env.js';

/**
 * Central error handler. This is the only place that turns errors into
 * HTTP responses, so the client always gets the same error shape.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      success: false,
      message: err.message,
      code: err.code,
      ...(err.details !== undefined ? { details: err.details } : {}),
    };
    res.status(err.statusCode).json(body);
    return;
  }

  // Body-parser rejects a body that is larger than the route limit.
  if (
    err &&
    typeof err === 'object' &&
    ((err as { type?: string }).type === 'entity.too.large' ||
      (err as { status?: number }).status === 413)
  ) {
    const body: ApiErrorBody = {
      success: false,
      message: 'The video file is larger than 50 MB. Choose a shorter video.',
      code: 'PAYLOAD_TOO_LARGE',
    };
    res.status(413).json(body);
    return;
  }

  // Body-parser sends SyntaxError for bad JSON.
  if (err instanceof SyntaxError && 'body' in err) {
    const body: ApiErrorBody = {
      success: false,
      message: 'The request body is not valid JSON',
      code: 'INVALID_JSON',
    };
    res.status(400).json(body);
    return;
  }

  // Unexpected error: log it, but keep internals out of the response.
  console.error('[unhandled error]', err);
  const body: ApiErrorBody = {
    success: false,
    message: 'An unexpected error occurred',
    code: 'INTERNAL_ERROR',
    ...(!config.isProduction && err instanceof Error
      ? { details: { name: err.name, message: err.message } }
      : {}),
  };
  res.status(500).json(body);
}

export function notFoundHandler(req: Request, res: Response): void {
  const body: ApiErrorBody = {
    success: false,
    message: `No route matches ${req.method} ${req.path}`,
    code: 'ROUTE_NOT_FOUND',
  };
  res.status(404).json(body);
}
