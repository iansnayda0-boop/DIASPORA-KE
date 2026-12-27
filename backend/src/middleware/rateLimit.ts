import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../utils/AppError.js';

/**
 * Small fixed-window rate limiter for public endpoints.
 *
 * It counts requests in memory, per server process. That is enough to stop one
 * caller from flooding an endpoint. For several server instances, move the
 * counter to a shared store (Redis or the database) in a later phase.
 */
export interface RateLimitOptions {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Requests allowed per window and key. */
  max: number;
  /** How to identify the caller. Default: client address. */
  key?: (request: Request) => string;
  message?: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_TRACKED_KEYS = 5000;

export function rateLimit(options: RateLimitOptions): RequestHandler {
  const { windowMs, max } = options;
  const buckets = new Map<string, Bucket>();
  const keyOf = options.key ?? ((request: Request) => request.ip ?? 'unknown');
  const message = options.message ?? 'Too many requests. Please wait a moment and try again.';

  function dropExpired(now: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  return (request: Request, response: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = keyOf(request);
    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= MAX_TRACKED_KEYS) dropExpired(now);
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    bucket.count += 1;

    if (bucket.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      response.setHeader('Retry-After', String(retryAfterSeconds));
      next(new AppError(429, 'RATE_LIMITED', message));
      return;
    }

    next();
  };
}
