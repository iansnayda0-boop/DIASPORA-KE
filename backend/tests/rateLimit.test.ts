import { describe, expect, it } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from '../src/middleware/rateLimit.js';
import { AppError } from '../src/utils/AppError.js';

function call(
  guard: (req: Request, res: Response, next: NextFunction) => void,
  request: Request,
  response: Response,
): unknown {
  let outcome: unknown = 'next';
  guard(request, response, (error?: unknown) => {
    outcome = error ?? 'next';
  });
  return outcome;
}

function fakeRequest(ip = '127.0.0.1', email = 'member@example.com'): Request {
  return { ip, body: { email } } as unknown as Request;
}

function fakeResponse(): Response {
  const headers: Record<string, string> = {};
  return {
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
    getHeader: (name: string) => headers[name],
  } as unknown as Response;
}

describe('rateLimit', () => {
  it('allows requests up to the limit', () => {
    const guard = rateLimit({ windowMs: 60_000, max: 2 });
    const request = fakeRequest();

    expect(call(guard, request, fakeResponse())).toBe('next');
    expect(call(guard, request, fakeResponse())).toBe('next');
  });

  it('blocks the request that goes over the limit', () => {
    const guard = rateLimit({ windowMs: 60_000, max: 2 });
    const request = fakeRequest();

    call(guard, request, fakeResponse());
    call(guard, request, fakeResponse());
    const outcome = call(guard, request, fakeResponse());

    expect(outcome).toBeInstanceOf(AppError);
    expect((outcome as AppError).statusCode).toBe(429);
    expect((outcome as AppError).code).toBe('RATE_LIMITED');
  });

  it('counts each key separately', () => {
    const guard = rateLimit({
      windowMs: 60_000,
      max: 1,
      key: (request) => String(request.body?.email ?? 'unknown'),
    });

    expect(call(guard, fakeRequest('1.1.1.1', 'a@example.com'), fakeResponse())).toBe('next');
    expect(call(guard, fakeRequest('1.1.1.1', 'b@example.com'), fakeResponse())).toBe('next');
    expect(call(guard, fakeRequest('1.1.1.1', 'a@example.com'), fakeResponse())).toBeInstanceOf(
      AppError,
    );
  });

  it('sets a Retry-After header when it blocks', () => {
    const guard = rateLimit({ windowMs: 60_000, max: 1 });
    const request = fakeRequest();

    call(guard, request, fakeResponse());
    const response = fakeResponse();
    call(guard, request, response);

    expect(response.getHeader('Retry-After')).toBeDefined();
  });

  it('counts again after the window ends', () => {
    const guard = rateLimit({ windowMs: 20, max: 1 });
    const request = fakeRequest();

    expect(call(guard, request, fakeResponse())).toBe('next');

    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(call(guard, request, fakeResponse())).toBe('next');
        resolve();
      }, 30);
    });
  });
});
