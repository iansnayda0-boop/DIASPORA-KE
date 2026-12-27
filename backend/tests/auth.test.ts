import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers/server.js';

/**
 * Security tests (SEC/TEST-01). Setup disables Supabase configuration so
 * requests are deterministic and never contact an external project.
 */
describe('protected endpoints reject bad authentication', () => {
  let api: TestServer;

  beforeAll(async () => {
    api = await startTestServer();
  });

  afterAll(async () => {
    await api.close();
  });

  const protectedPaths = ['/api/auth/me', '/api/auth/status', '/api/profiles/me'];

  it.each(protectedPaths)('rejects %s without a token', async (path) => {
    const response = await fetch(`${api.baseUrl}${path}`);
    const body = (await response.json()) as { success: boolean; code: string };

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.code).toBe('MISSING_TOKEN');
  });

  it('rejects a malformed Authorization header', async () => {
    const response = await fetch(`${api.baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Token abc.def.ghi' },
    });
    const body = (await response.json()) as { code: string };

    expect(response.status).toBe(401);
    expect(body.code).toBe('MALFORMED_TOKEN');
  });

  it('rejects a token that is not a JWT', async () => {
    const response = await fetch(`${api.baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer not-a-jwt' },
    });
    const body = (await response.json()) as { code: string };

    expect(response.status).toBe(401);
    expect(body.code).toBe('MALFORMED_TOKEN');
  });

  it('rejects a forged JWT when Supabase is not configured', async () => {
    const forged = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.signature';
    const response = await fetch(`${api.baseUrl}/api/profiles/me`, {
      headers: { Authorization: `Bearer ${forged}` },
    });
    const body = (await response.json()) as { success: boolean; code: string };

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.code).toBe('SUPABASE_NOT_CONFIGURED');
  });

  it('rejects a bad email before it talks to Supabase', async () => {
    const response = await fetch(`${api.baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    const body = (await response.json()) as {
      code: string;
      details: { field: string; message: string }[];
    };

    expect(response.status).toBe(400);
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.details[0]?.field).toBe('email');
  });

  it('does not echo secrets from a failed request', async () => {
    const response = await fetch(`${api.baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer eyJ.abc.def' },
    });
    const text = await response.text();

    // No Supabase project is configured in this environment, so a well-formed
    // but unverifiable token stops at the configuration guard.
    expect(response.status).toBe(503);
    expect(text).not.toContain('eyJ.abc.def');
    expect(text).not.toContain('stack');
  });
});
