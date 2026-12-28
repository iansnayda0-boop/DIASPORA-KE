import { describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { authorize, authorizeAtLeast, authorizePermission } from '../src/middleware/authorize.js';
import type { AppRole, AuthenticatedUser } from '../src/types/auth.js';

function makeUser(role: AppRole | null): AuthenticatedUser {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'member@example.com',
    emailVerified: true,
    role,
    rbacRole: role === 'ADMINISTRATOR' ? 'admin' : 'member',
    rbacRoleName: role === 'ADMINISTRATOR' ? 'Admin' : 'Member',
    permissions: role === 'ADMINISTRATOR' ? ['users.view'] : [],
    accountStatus: 'ACTIVE',
    accessToken: 'header.payload.signature',
  };
}

function run(guard: (req: Request, res: Response, next: (err?: unknown) => void) => void, role: AppRole | null) {
  const request = { auth: makeUser(role) } as unknown as Request;
  const response = {} as Response;
  let outcome: { kind: 'next' } | { kind: 'error'; value: unknown } | null = null;

  guard(request, response, (error?: unknown) => {
    outcome = error ? { kind: 'error', value: error } : { kind: 'next' };
  });

  return outcome;
}

describe('authorize', () => {
  it('allows a listed role', () => {
    expect(run(authorize('DIASPORA_MEMBER'), 'DIASPORA_MEMBER')).toEqual({ kind: 'next' });
  });

  it('blocks a role that is not listed', () => {
    const outcome = run(authorize('ADMINISTRATOR'), 'DIASPORA_MEMBER');
    expect(outcome?.kind).toBe('error');
  });

  it('denies access when no role can be established', () => {
    const outcome = run(authorize('DIASPORA_MEMBER'), null);
    expect(outcome?.kind).toBe('error');
  });

  it('treats a higher role as enough for authorizeAtLeast', () => {
    expect(run(authorizeAtLeast('DIASPORA_MEMBER'), 'MODERATOR')).toEqual({ kind: 'next' });
  });

  it('blocks a lower role for authorizeAtLeast', () => {
    const outcome = run(authorizeAtLeast('MODERATOR'), 'COMMUNITY_ORGANISER');
    expect(outcome?.kind).toBe('error');
  });

  it('defaults to deny with no user on the request', () => {
    const request = {} as Request;
    const response = {} as Response;
    let outcome: 'next' | 'error' | null = null;

    authorizeAtLeast('DIASPORA_MEMBER')(request, response, (error?: unknown) => {
      outcome = error ? 'error' : 'next';
    });

    expect(outcome).toBe('error');
  });

  it('allows only database-resolved permissions', () => {
    expect(run(authorizePermission('users.view'), 'ADMINISTRATOR')).toEqual({ kind: 'next' });
    expect(run(authorizePermission('roles.create'), 'ADMINISTRATOR')?.kind).toBe('error');
  });
});
