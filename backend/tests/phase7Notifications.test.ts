import { describe, expect, it } from 'vitest';
import {
  accountStatusChanged,
  communityJoinRequested,
  connectionRequestReceived,
  displayNameOf,
  eventCancelled,
  messageReceived,
  moderationAction,
  reportStatusUpdated,
} from '../src/modules/notifications/services/notificationTemplate.service.js';
import {
  DEFAULT_PREFERENCES,
  isCategoryEnabledByPreference,
  toPreferencesView,
} from '../src/modules/notifications/services/notificationPreference.service.js';
import { notify } from '../src/modules/notifications/services/notificationDispatcher.service.js';
import { NOTIFICATION_CATEGORIES } from '../src/modules/notifications/notification.types.js';

describe('notification templates', () => {
  it('falls back to a safe display name', () => {
    expect(displayNameOf(null)).toBe('Diaspora member');
    expect(displayNameOf({ full_name: '  ', username: null })).toBe('Diaspora member');
    expect(displayNameOf({ full_name: 'Amina', username: 'amina' })).toBe('Amina');
  });

  it('strips control characters and clamps long names', () => {
    const content = connectionRequestReceived('Eve\n\r\t' + 'x'.repeat(300), 'user-1');
    expect(content.title).toBe('New connection request');
    expect(content.body).not.toMatch(/[\n\r\t]/);
    expect(content.body.length).toBeLessThanOrEqual(140);
    expect(content.linkPath).toBe('/people/user-1');
  });

  it('does not include message content in a message notification', () => {
    const content = messageReceived('Brian', 'conversation-1');
    expect(content.category).toBe('MESSAGING');
    expect(content.body).toContain('private message');
    expect(content.linkPath).toBe('/messages/conversation-1');
  });

  it('builds community request and decision content safely', () => {
    const request = communityJoinRequested('Kenyans in Berlin\u0000', 'Amina', 'community-1');
    expect(request.body).not.toContain('\u0000');
    expect(request.linkPath).toBe('/communities/community-1');
    expect(request.type).toBe('COMMUNITY_JOIN_REQUEST');
  });

  it('never mentions moderator notes or reporter identity in moderation text', () => {
    const report = reportStatusUpdated('ACTION_TAKEN');
    expect(report.body.toLowerCase()).not.toContain('moderator');
    expect(report.body.toLowerCase()).not.toContain('internal');
    const action = moderationAction('WARN_USER', 'Repeated spam');
    expect(action.body).toContain('Repeated spam');
    expect(action.linkPath).toBeNull();
    const removed = moderationAction('REMOVE_CONTENT', 'Abusive message');
    expect(removed.linkPath).toBeNull();
  });

  it('uses existing destinations for event and account notifications', () => {
    const event = eventCancelled('Annual meetup', 'community-9');
    expect(event.linkPath).toBe('/communities/community-9');
    expect(eventCancelled('Standalone', null).linkPath).toBe('/dashboard');
    expect(accountStatusChanged('SUSPENDED').linkPath).toBe('/account/restricted');
    expect(accountStatusChanged('ACTIVE').category).toBe('ACCOUNT');
  });
});

describe('notification preferences logic', () => {
  const allOff = {
    connections: false,
    communities: false,
    events: false,
    messages: false,
    moderation: false,
    system: false,
  };

  it('maps each optional category to its column', () => {
    const on = { ...allOff, connections: true, events: true };
    expect(isCategoryEnabledByPreference(on, 'CONNECTIONS')).toBe(true);
    expect(isCategoryEnabledByPreference(on, 'EVENTS')).toBe(true);
    expect(isCategoryEnabledByPreference(on, 'MESSAGING')).toBe(false);
  });

  it('always delivers ACCOUNT notifications, even when every toggle is off', () => {
    for (const category of NOTIFICATION_CATEGORIES) {
      const expected = category === 'ACCOUNT';
      expect(isCategoryEnabledByPreference(allOff, category)).toBe(expected);
    }
  });

  it('returns defaults when the user has no saved row', () => {
    const view = toPreferencesView(null);
    expect(view.inAppEnabled).toBe(DEFAULT_PREFERENCES.in_app_enabled);
    expect(view.emailEnabled).toBe(true);
    expect(view.alwaysOnCategories).toEqual(['ACCOUNT']);
    expect(view.updatedAt).toBeNull();
  });
});

describe('central notify guard', () => {
  it('skips cleanly when the backend service role is not configured', async () => {
    const result = await notify({
      recipientId: '00000000-0000-4000-8000-000000000000',
      content: connectionRequestReceived('Amina', '00000000-0000-4000-8000-000000000001'),
      dedupeKey: 'test:1',
    });
    expect(result).toEqual({
      notificationId: null,
      duplicate: false,
      emailQueued: false,
      skipped: true,
    });
  });

  it('skips cleanly for an invalid recipient id', async () => {
    const result = await notify({
      recipientId: 'not-a-user',
      content: connectionRequestReceived('Amina', '00000000-0000-4000-8000-000000000001'),
    });
    expect(result.skipped).toBe(true);
  });
});
