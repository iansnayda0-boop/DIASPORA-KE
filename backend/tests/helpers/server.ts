import type { Server } from 'node:http';
import { createApp } from '../../src/app.js';

export interface TestServer {
  baseUrl: string;
  close: () => Promise<void>;
}

/** Starts the real Express app on a free port. No mocks, no fake requests. */
export async function startTestServer(): Promise<TestServer & { server: Server }> {
  const server = createApp().listen(0);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Test server did not bind to a TCP port');
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    server,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
