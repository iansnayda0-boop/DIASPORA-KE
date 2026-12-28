import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers/server.js';

/**
 * Route-level checks for the Phase 7 API. Supabase is not configured in this
 * test environment, so each request stops at the authentication guard. Live
 * database and two-user checks are described in docs/PHASE_7/PHASE_7_TEST_REPORT.md.
 */
describe('phase 7 notification routes require authentication', () => {
  let api: TestServer;

  beforeAll(async () => {
    api = await startTestServer();
  });

  afterAll(async () => {
    await api.close();
  });

  const id = '00000000-0000-4000-8000-000000000000';

  const protectedRequests: { method: string; path: string }[] = [
    { method: 'GET', path: '/api/notifications' },
    { method: 'GET', path: '/api/notifications/unread-count' },
    { method: 'GET', path: `/api/notifications/${id}` },
    { method: 'PATCH', path: `/api/notifications/${id}/read` },
    { method: 'PATCH', path: '/api/notifications/read-all' },
    { method: 'DELETE', path: `/api/notifications/${id}` },
    { method: 'GET', path: '/api/notification-preferences' },
    { method: 'PATCH', path: '/api/notification-preferences' },
  ];

  it.each(protectedRequests)('$method $path returns 401 without a token', async ({ method, path }) => {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json' },
    });
    expect(response.status).toBe(401);
  });
});
