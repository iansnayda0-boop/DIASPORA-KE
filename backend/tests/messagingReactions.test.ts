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
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = messagingError(
      { code: 'PGRST204', message: "Could not find the 'emoji' column" },
      'Message reactions could not be loaded',
    );

    expect(error.code).toBe('MESSAGING_SCHEMA_OUTDATED');
    expect(error.statusCode).toBe(503);
  });

  it('names the unresolved function and logs the real PostgREST error', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = messagingError(
      {
        code: 'PGRST202',
        message: 'Could not find the function public.send_message(p_client_message_id, p_content, p_conversation, p_reply_to) in the schema cache',
      },
      'The message could not be sent',
      'send_message',
    );

    expect(error.code).toBe('MESSAGING_RPC_UNRESOLVED');
    expect(error.statusCode).toBe(503);
    expect(error.message).toContain('send_message');
    expect(error.message).toContain('0057');
    expect(log).toHaveBeenCalledWith(
      '[messaging] database request failed',
      expect.objectContaining({ function: 'send_message', code: 'PGRST202' }),
    );
  });

  it('classifies a missing SQL function as an unresolved RPC', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = messagingError(
      { code: '42883', message: 'function public.get_message_reactions(uuid[]) does not exist' },
      'Message reactions could not be loaded',
      'get_message_reactions',
    );

    expect(error.code).toBe('MESSAGING_RPC_UNRESOLVED');
    expect(error.message).toContain('get_message_reactions');
  });
});
