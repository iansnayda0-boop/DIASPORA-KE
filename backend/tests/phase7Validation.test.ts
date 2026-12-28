import { describe, expect, it } from 'vitest';
import {
  notificationIdSchema,
  notificationListQuerySchema,
  notificationPreferencesUpdateSchema,
} from '../src/modules/notifications/notification.validation.js';

describe('notification list query validation', () => {
  it('applies safe defaults', () => {
    const result = notificationListQuerySchema.parse({});
    expect(result).toEqual({ page: 1, limit: 20 });
  });

  it('accepts filters and clamps string numbers', () => {
    const result = notificationListQuerySchema.parse({
      page: '2',
      limit: '10',
      unread: 'true',
      category: 'CONNECTIONS',
    });
    expect(result).toEqual({ page: 2, limit: 10, unread: 'true', category: 'CONNECTIONS' });
  });

  it.each([
    { page: 0 },
    { page: 'abc' },
    { limit: 51 },
    { unread: 'yes' },
    { category: 'UNKNOWN' },
  ])('rejects invalid query %o', (query) => {
    expect(notificationListQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('notification id validation', () => {
  it('accepts a uuid', () => {
    expect(
      notificationIdSchema.safeParse({ id: '00000000-0000-4000-8000-000000000000' }).success,
    ).toBe(true);
  });

  it('rejects a non-uuid id', () => {
    expect(notificationIdSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('notification preference validation', () => {
  it('accepts a partial update', () => {
    const result = notificationPreferencesUpdateSchema.parse({ emailEnabled: false, events: true });
    expect(result).toEqual({ emailEnabled: false, events: true });
  });

  it('rejects an empty update', () => {
    expect(notificationPreferencesUpdateSchema.safeParse({}).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(notificationPreferencesUpdateSchema.safeParse({ phone: true }).success).toBe(false);
  });

  it('rejects non-boolean values', () => {
    expect(notificationPreferencesUpdateSchema.safeParse({ emailEnabled: 'no' }).success).toBe(false);
  });
});
