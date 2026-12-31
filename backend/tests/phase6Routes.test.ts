import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers/server.js';

/**
 * Route-level checks for the Phase 6 API. Supabase is not configured in this
 * environment, so every request stops at the authentication guard. These tests
 * prove the routes exist and deny anonymous access. They do not prove database
 * behaviour; the live RLS script is docs/PHASE_6/VERIFICATION/rls_phase6.sql.
 */
describe('phase 6 routes require authentication', () => {
  let api: TestServer;

  beforeAll(async () => {
    api = await startTestServer();
  });

  afterAll(async () => {
    await api.close();
  });

  const id = '00000000-0000-4000-8000-000000000000';

  const protectedRequests: { method: string; path: string }[] = [
    // Messaging
    { method: 'GET', path: '/api/conversations' },
    { method: 'GET', path: '/api/conversations/verified-members' },
    { method: 'GET', path: '/api/conversations/privacy' },
    { method: 'GET', path: '/api/conversations/unread-count' },
    { method: 'POST', path: '/api/conversations' },
    { method: 'GET', path: `/api/conversations/${id}` },
    { method: 'GET', path: `/api/conversations/${id}/messages` },
    { method: 'POST', path: `/api/conversations/${id}/messages` },
    { method: 'PATCH', path: `/api/conversations/${id}/read` },
    { method: 'PATCH', path: `/api/conversations/${id}/messages/${id}` },
    { method: 'DELETE', path: `/api/conversations/${id}/messages/${id}` },
    { method: 'POST', path: `/api/conversations/messages/${id}/read` },
    { method: 'GET', path: `/api/conversations/messages/${id}/reads` },
    { method: 'GET', path: `/api/conversations/messages/reactions?messageIds=${id}` },
    { method: 'POST', path: `/api/conversations/messages/${id}/reactions` },
    { method: 'PATCH', path: `/api/conversations/${id}/favourite` },
    { method: 'PATCH', path: `/api/conversations/${id}/archive` },
    { method: 'POST', path: `/api/conversations/${id}/messages/attachments` },
    { method: 'PATCH', path: '/api/conversations/privacy/me' },
    { method: 'POST', path: '/api/conversations/presence' },

    // Blocking and reporting
    { method: 'GET', path: '/api/blocks' },
    { method: 'POST', path: '/api/blocks' },
    { method: 'DELETE', path: `/api/blocks/${id}` },
    { method: 'GET', path: '/api/reports/me' },
    { method: 'POST', path: '/api/reports' },

    // Moderation
    { method: 'GET', path: '/api/moderation/reports' },
    { method: 'GET', path: `/api/moderation/reports/${id}` },
    { method: 'PATCH', path: `/api/moderation/reports/${id}/assign` },
    { method: 'PATCH', path: `/api/moderation/reports/${id}/status` },
    { method: 'POST', path: `/api/moderation/reports/${id}/actions` },
    { method: 'POST', path: `/api/moderation/reports/${id}/notes` },
    { method: 'GET', path: '/api/moderation/stats' },
    { method: 'GET', path: '/api/moderation/actions' },
    { method: 'POST', path: `/api/moderation/restrictions/${id}/revoke` },
  ];

  it.each(protectedRequests)('$method $path returns 401 without a token', async ({ method, path }) => {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json' },
    });
    expect(response.status).toBe(401);
  });
});
