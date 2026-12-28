import { describe, expect, it } from 'vitest';
import {
  buildNotificationQuery,
  categoryLabel,
  formatRelativeTime,
  isSafeAppPath,
} from './notificationUtils';

describe('notification utilities', () => {
  it('accepts only app-relative paths', () => {
    expect(isSafeAppPath('/notifications')).toBe(true);
    expect(isSafeAppPath('/messages/123')).toBe(true);
    expect(isSafeAppPath('https://evil.example')).toBe(false);
    expect(isSafeAppPath('//evil.example')).toBe(false);
    expect(isSafeAppPath(null)).toBe(false);
  });

  it('formats relative timestamps', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    expect(formatRelativeTime('2026-12-28T11:59:40Z', now)).toBe('Just now');
    expect(formatRelativeTime('2026-12-28T11:55:00Z', now)).toBe('5 min ago');
    expect(formatRelativeTime('2026-12-28T09:00:00Z', now)).toBe('3 h ago');
    expect(formatRelativeTime('2026-12-27T12:00:00Z', now)).toBe('Yesterday');
    expect(formatRelativeTime('2026-12-20T12:00:00Z', now)).toContain('2026');
  });

  it('builds list query strings with only valid parameters', () => {
    expect(buildNotificationQuery({ page: 2, limit: 10, unread: true, category: 'EVENTS' })).toBe(
      'page=2&limit=10&unread=true&category=EVENTS',
    );
    expect(buildNotificationQuery({})).toBe('page=1&limit=20');
  });

  it('returns a readable category label', () => {
    expect(categoryLabel('CONNECTIONS')).toBe('Connections');
  });
});
