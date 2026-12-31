import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadReactionRowsSafely } from '../src/modules/messaging/messaging.service.js';
import { messagingError } from '../src/modules/messaging/messaging.repository.js';

describe('message reaction loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps an empty reaction set as a successful result', async () => {
    const result = await loadReactionRowsSafely(async () => []);

    expect(result).toEqual({ rows: [], error: null });
  });

  it('returns message history fallback state when only reaction loading fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await loadReactionRowsSafely(async () => {
      throw new Error('missing emoji column');
    });

    expect(result).toEqual({ rows: [], error: 'Message reactions could not be loaded.' });
  });

  it('classifies a missing reaction column as an outdated messaging schema', () => {
    const error = messagingError(
      { code: 'PGRST204', message: "Could not find the 'emoji' column" },
      'Message reactions could not be loaded',
    );

    expect(error.code).toBe('MESSAGING_SCHEMA_OUTDATED');
    expect(error.statusCode).toBe(503);
  });
});
