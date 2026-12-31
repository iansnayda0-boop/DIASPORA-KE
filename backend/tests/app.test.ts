import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { assertServerPort } from '../src/config/env.js';

describe('server configuration', () => {
  it.each([1, 65535])('accepts port %i', (port) => {
    expect(() => assertServerPort(port)).not.toThrow();
  });

  it.each([0, -1, 65536, 1.5, Number.NaN])('rejects invalid port %i', (port) => {
    expect(() => assertServerPort(port)).toThrow('PORT must be an integer between 1 and 65535');
  });
});

describe('not-found response', () => {
  let baseUrl: string;
  let closeServer: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    const server = createApp().listen(0);
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Test server did not bind to a TCP port');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
  });

  afterAll(async () => {
    await closeServer?.();
  });

  it('does not echo query-string values', async () => {
    const response = await fetch(`${baseUrl}/api/missing?token=private-value`);
    const body: unknown = await response.json();

    expect(response.status).toBe(404);
    expect(JSON.stringify(body)).not.toContain('private-value');
    expect(body).toMatchObject({
      success: false,
      message: 'No route matches GET /api/missing',
      code: 'ROUTE_NOT_FOUND',
    });
  });

  it('allows the deployed GitHub Pages origin through CORS', async () => {
    const response = await fetch(`${baseUrl}/api/missing`, {
      headers: { Origin: 'https://iansnayda0-boop.github.io' },
    });

    expect(response.headers.get('access-control-allow-origin')).toBe(
      'https://iansnayda0-boop.github.io',
    );
  });
});
