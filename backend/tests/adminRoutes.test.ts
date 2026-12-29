import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers/server.js';

/**
 * Route-level checks for the RBAC administration API. Supabase is not
 * configured in this environment, so every request stops at the authentication
 * guard. These tests prove the routes exist and deny anonymous access. They do
 * not prove database behaviour; that is covered by
 * database/tests/role_based_access_control_test.sql.
 */
describe('admin routes require authentication', () => {
  let api: TestServer;

  beforeAll(async () => {
    api = await startTestServer();
  });

  afterAll(async () => {
    await api.close();
  });

  const id = '00000000-0000-4000-8000-000000000000';

  const protectedRequests: { method: string; path: string }[] = [
    { method: 'GET', path: '/api/admin/overview' },
    { method: 'GET', path: '/api/admin/users' },
    { method: 'GET', path: `/api/admin/users/${id}` },
    { method: 'DELETE', path: `/api/admin/users/${id}` },
    { method: 'GET', path: `/api/admin/users/${id}/role-history` },
    { method: 'POST', path: `/api/admin/users/${id}/role` },
    { method: 'PATCH', path: `/api/admin/users/${id}/status` },
    { method: 'PATCH', path: `/api/admin/users/${id}/profile` },
    { method: 'GET', path: '/api/admin/roles' },
    { method: 'POST', path: '/api/admin/roles' },
    { method: 'PATCH', path: '/api/admin/roles/member' },
    { method: 'DELETE', path: '/api/admin/roles/custom_role' },
    { method: 'PUT', path: '/api/admin/roles/member/permissions' },
    { method: 'POST', path: '/api/admin/permissions' },
    { method: 'GET', path: '/api/admin/restrictions' },
    { method: 'GET', path: '/api/admin/audit' },
  ];

  it.each(protectedRequests)('$method $path returns 401 without a token', async ({ method, path }) => {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json' },
    });
    expect(response.status).toBe(401);
  });
});
