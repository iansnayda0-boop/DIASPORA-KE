import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers/server.js';

/**
 * Route-level checks for the Phase 4 API. Supabase is not configured in this
 * environment (tests/setup.ts), so every request stops at the authentication
 * guard. These tests prove the routes exist and deny anonymous access; they do
 * not prove the database behaviour. Live database tests need a real project,
 * which is recorded as NOT TESTED in docs/testing/PHASE_4_TEST_REPORT.md.
 */
describe('phase 4 routes require authentication', () => {
  let api: TestServer;

  beforeAll(async () => {
    api = await startTestServer();
  });

  afterAll(async () => {
    await api.close();
  });

  const protectedRequests: { method: string; path: string }[] = [
    { method: 'GET', path: '/api/discovery/people' },
    { method: 'GET', path: '/api/discovery/people/00000000-0000-4000-8000-000000000000' },
    { method: 'GET', path: '/api/discovery/countries' },
    { method: 'GET', path: '/api/discovery/cities' },
    { method: 'GET', path: '/api/discovery/interests' },
    { method: 'GET', path: '/api/communities' },
    { method: 'GET', path: '/api/communities/me' },
    { method: 'GET', path: '/api/communities/categories' },
    { method: 'POST', path: '/api/communities' },
    { method: 'GET', path: '/api/communities/00000000-0000-4000-8000-000000000000' },
    { method: 'PATCH', path: '/api/communities/00000000-0000-4000-8000-000000000000' },
    { method: 'GET', path: '/api/communities/00000000-0000-4000-8000-000000000000/members' },
    { method: 'GET', path: '/api/communities/00000000-0000-4000-8000-000000000000/requests' },
    { method: 'POST', path: '/api/communities/00000000-0000-4000-8000-000000000000/join' },
    { method: 'DELETE', path: '/api/communities/00000000-0000-4000-8000-000000000000/request' },
    { method: 'POST', path: '/api/communities/00000000-0000-4000-8000-000000000000/leave' },
    {
      method: 'PATCH',
      path: '/api/communities/00000000-0000-4000-8000-000000000000/requests/00000000-0000-4000-8000-000000000001',
    },
    {
      method: 'PATCH',
      path: '/api/communities/00000000-0000-4000-8000-000000000000/members/00000000-0000-4000-8000-000000000001/role',
    },
    {
      method: 'DELETE',
      path: '/api/communities/00000000-0000-4000-8000-000000000000/members/00000000-0000-4000-8000-000000000001',
    },
    { method: 'POST', path: '/api/communities/00000000-0000-4000-8000-000000000000/transfer-ownership' },
    { method: 'PUT', path: '/api/communities/00000000-0000-4000-8000-000000000000/image' },
    { method: 'DELETE', path: '/api/communities/00000000-0000-4000-8000-000000000000/image' },
  ];

  it.each(protectedRequests)('$method $path returns 401 without a token', async ({ method, path }) => {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      ...(method === 'GET' || method === 'DELETE'
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: '{}' }),
    });
    const body = (await response.json()) as { success: boolean; code: string };

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.code).toBe('MISSING_TOKEN');
  });

  it('does not create a community without a token, even with a full body', async () => {
    const response = await fetch(`${api.baseUrl}/api/communities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Kenyans in Germany',
        description: 'A community for Kenyans who live and work in Germany.',
        country: 'Germany',
        city: 'Berlin',
        category: 'social-cultural',
        visibility: 'PUBLIC',
        joinPolicy: 'OPEN',
      }),
    });

    expect(response.status).toBe(401);
  });

  it('rejects a forged token before any database call', async () => {
    const forged = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.signature';
    const response = await fetch(`${api.baseUrl}/api/communities`, {
      headers: { Authorization: `Bearer ${forged}` },
    });
    const body = (await response.json()) as { code: string };

    expect(response.status).toBe(503);
    expect(body.code).toBe('SUPABASE_NOT_CONFIGURED');
  });

  it('still serves the phase 3 health check', async () => {
    const response = await fetch(`${api.baseUrl}/api/health`);
    const body = (await response.json()) as {
      success: boolean;
      data: { status: string; overallStatus: string; checks: Record<string, unknown> };
    };

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ok');
    expect(body.data.overallStatus).toBe('configuration_error');
    expect(body.data.checks).toHaveProperty('database');
    expect(body.data.checks).toHaveProperty('auth');
    expect(body.data.checks).toHaveProperty('storage');
  });
});
