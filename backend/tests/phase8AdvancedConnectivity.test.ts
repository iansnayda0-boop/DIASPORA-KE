import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { peopleQuerySchema } from '../src/modules/discovery/discovery.validation.js';
import {
  createEventSchema,
  eventQuerySchema,
  eventShapeProblems,
} from '../src/modules/events/event.validation.js';
import {
  eventAnnouncement,
  eventRegistrationApproved,
  eventReminder,
  eventWaitlistPromoted,
} from '../src/modules/notifications/services/notificationTemplate.service.js';
import { dispatchEventReminders } from '../src/modules/events/eventReminder.service.js';
import { eventError } from '../src/modules/events/event.repository.js';
import { startTestServer, type TestServer } from './helpers/server.js';

describe('phase 8 advanced connectivity validation', () => {
  it('parses combined discovery filters and caps interest slugs at eight', () => {
    const parsed = peopleQuerySchema.parse({
      q: 'Wanjiru',
      country: 'Canada',
      city: 'Toronto',
      profession: 'Nurse',
      interests: 'technology,career,health,arts,music,sports,faith,family,travel,extra',
      languages: 'English,Swahili',
      verified: 'true',
      nearMe: 'true',
      sort: 'active',
    });
    expect(parsed.interests).toHaveLength(8);
    expect(parsed.languages).toEqual(['english', 'swahili']);
    expect(parsed.verified).toBe('true');
    expect(parsed.nearMe).toBe('true');
    expect(parsed.sort).toBe('active');
  });

  it('rejects an invalid member id in the community filter', () => {
    expect(peopleQuerySchema.safeParse({ community: 'not-a-uuid' }).success).toBe(false);
  });

  it('accepts the new event sorts and caps page size at 24', () => {
    expect(eventQuerySchema.parse({ sort: 'popular' }).sort).toBe('popular');
    expect(eventQuerySchema.parse({ sort: 'featured' }).sort).toBe('featured');
    expect(eventQuerySchema.safeParse({ limit: '25' }).success).toBe(false);
  });

  it('requires venue details for physical events and a meeting link for online events', () => {
    const base = {
      title: 'Diaspora meetup',
      description: 'A long enough description for the event validation test.',
      category: 'professional-networking',
      format: 'PHYSICAL' as const,
      visibility: 'PUBLIC' as const,
      startAt: '2026-10-10T10:00:00.000Z',
      endAt: '2026-10-10T12:00:00.000Z',
      timezone: 'Africa/Nairobi',
    };
    expect(createEventSchema.safeParse(base).success).toBe(false);
    expect(
      createEventSchema.safeParse({
        ...base,
        country: 'Kenya',
        city: 'Nairobi',
        venueName: 'Hall',
        venueLocation: '1 Example Road',
      }).success,
    ).toBe(true);
    expect(
      createEventSchema.safeParse({
        ...base,
        format: 'ONLINE',
      }).success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({
        ...base,
        format: 'ONLINE',
        onlinePlatform: 'Zoom',
        onlineMeetingUrl: 'https://example.org/meeting',
        registrationRequiresApproval: true,
        waitlistEnabled: false,
      }).success,
    ).toBe(true);
  });

  it('rejects end times before start times and late registration deadlines', () => {
    const problems = eventShapeProblems({
      ...{
        title: 'x',
        description: 'x',
        category: 'professional-networking',
        format: 'PHYSICAL' as const,
        visibility: 'PUBLIC' as const,
        timezone: 'UTC',
      },
      startAt: '2026-10-10T12:00:00.000Z',
      endAt: '2026-10-10T10:00:00.000Z',
      registrationDeadline: '2026-10-10T13:00:00.000Z',
      country: 'Kenya',
      city: 'Nairobi',
      venueName: 'Hall',
      venueLocation: 'Road',
    });
    expect(problems.some((item) => item.field === 'endAt')).toBe(true);
    expect(problems.some((item) => item.field === 'registrationDeadline')).toBe(true);
  });

  it('builds event notification links to the event detail page', () => {
    const reminder = eventReminder('Annual meetup', 'evt-1', 24);
    expect(reminder.linkPath).toBe('/events/evt-1');
    expect(reminder.category).toBe('EVENTS');
    expect(eventWaitlistPromoted('Annual meetup', 'evt-1').type).toBe('EVENT_WAITLIST_PROMOTED');
    expect(eventRegistrationApproved('Annual meetup', 'evt-1').title).toBe('Registration approved');
    expect(eventAnnouncement('Annual meetup', 'evt-1', 'Venue changed').body).toContain('Venue changed');
  });

  it('returns no reminder work when Supabase is not configured', async () => {
    await expect(dispatchEventReminders()).resolves.toEqual({
      eventsChecked: 0,
      remindersSent: 0,
      errors: 0,
    });
  });

  it('maps an unresolved event RPC to an actionable error and logs the real code', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = eventError(
      {
        code: 'PGRST202',
        message: 'Could not find the function public.create_event(p_registration_requires_approval) in the schema cache',
      },
      'The event could not be created',
      'create_event',
    );
    expect(error.code).toBe('EVENT_RPC_UNRESOLVED');
    expect(error.statusCode).toBe(503);
    expect(error.message).toContain('create_event');
    expect(error.message).toContain('0058');
    expect(log).toHaveBeenCalledWith(
      '[events] database request failed',
      expect.objectContaining({ function: 'create_event', code: 'PGRST202' }),
    );
  });

  it('maps missing event tables and columns to clear repair messages', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const missingTable = eventError(
      { code: '42P01', message: 'relation "public.events" does not exist' },
      'The event list could not be loaded',
    );
    expect(missingTable.code).toBe('EVENT_TABLES_MISSING');
    expect(missingTable.message).toContain('0058');

    const missingColumn = eventError(
      { code: 'PGRST204', message: "Could not find the 'registration_status' column" },
      'Your RSVP could not be loaded',
    );
    expect(missingColumn.code).toBe('EVENT_SCHEMA_OUTDATED');
    expect(missingColumn.message).toContain('0058');
  });
});

describe('phase 8 routes require authentication', () => {
  let api: TestServer;
  beforeAll(async () => {
    api = await startTestServer();
  });
  afterAll(async () => {
    await api.close();
  });

  const id = '00000000-0000-4000-8000-000000000000';
  const protectedRequests: { method: string; path: string }[] = [
    { method: 'GET', path: '/api/discovery/sections' },
    { method: 'GET', path: '/api/discovery/languages' },
    { method: 'GET', path: '/api/connections/suggestions' },
    { method: 'GET', path: '/api/events' },
    { method: 'POST', path: '/api/events' },
    { method: 'GET', path: `/api/events/${id}` },
    { method: 'PATCH', path: `/api/events/${id}` },
    { method: 'POST', path: `/api/events/${id}/cancel` },
    { method: 'POST', path: `/api/events/${id}/rsvp` },
    { method: 'POST', path: `/api/events/${id}/save` },
    { method: 'DELETE', path: `/api/events/${id}/save` },
    { method: 'GET', path: `/api/events/${id}/attendees` },
    { method: 'POST', path: `/api/events/${id}/registrations/${id}/review` },
    { method: 'GET', path: `/api/events/${id}/announcements` },
    { method: 'POST', path: `/api/events/${id}/announcements` },
    { method: 'GET', path: '/api/events/calendar-not-a-route' },
    { method: 'DELETE', path: '/api/notifications/clear' },
    { method: 'PATCH', path: `/api/notifications/${id}/unread` },
    { method: 'POST', path: `/api/moderation/events/${id}/hide` },
    { method: 'POST', path: `/api/moderation/events/${id}/restore` },
    { method: 'GET', path: '/api/admin/event-categories' },
    { method: 'PATCH', path: '/api/admin/events/00000000-0000-4000-8000-000000000001/featured' },
  ];

  it.each(protectedRequests)('$method $path returns 401 without a token', async ({ method, path }) => {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json' },
    });
    expect(response.status).toBe(401);
  });
});
