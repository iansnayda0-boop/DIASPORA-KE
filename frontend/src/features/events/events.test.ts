import { describe, expect, it } from 'vitest';
import { eventQuery, fromLocalInput, toLocalInput } from './services/eventService';
import { registrationLabel } from './eventUtils';
import { peopleQuery } from '../discovery/services/discoveryService';

describe('event service helpers', () => {
  it('serializes advanced event filters and sort order', () => {
    const params = new URLSearchParams(
      eventQuery({
        q: 'summit',
        category: 'business-conferences',
        format: 'HYBRID',
        country: 'Kenya',
        city: 'Nairobi',
        available: true,
        sort: 'featured',
        page: 2,
      }),
    );
    expect(params.get('q')).toBe('summit');
    expect(params.get('format')).toBe('HYBRID');
    expect(params.get('available')).toBe('true');
    expect(params.get('sort')).toBe('featured');
    expect(params.get('page')).toBe('2');
  });

  it('converts a wall-clock time in an IANA zone to UTC and back', () => {
    const utc = fromLocalInput('2026-08-14T18:00', 'Africa/Nairobi');
    expect(utc).toBe('2026-08-14T15:00:00.000Z');
    expect(toLocalInput(utc, 'Africa/Nairobi')).toBe('2026-08-14T18:00');
  });

  it('handles a daylight-saving zone conversion', () => {
    const summer = fromLocalInput('2026-07-01T12:00', 'America/New_York');
    expect(summer).toBe('2026-07-01T16:00:00.000Z');
    const winter = fromLocalInput('2026-01-15T12:00', 'America/New_York');
    expect(winter).toBe('2026-01-15T17:00:00.000Z');
  });

  it('labels registration states for the interface', () => {
    expect(registrationLabel('CONFIRMED')).toBe('Registered');
    expect(registrationLabel('WAITLISTED')).toBe('On the waitlist');
    expect(registrationLabel(null)).toBe('Not registered');
  });
});

describe('discovery advanced filters', () => {
  it('sends profession, languages, verification, community and near-me filters', () => {
    const params = new URLSearchParams(
      peopleQuery({
        profession: 'Engineer',
        languages: ['English', 'Swahili'],
        verified: 'true',
        community: 'community-1',
        nearMe: 'true',
        sort: 'active',
      }),
    );
    expect(params.get('profession')).toBe('Engineer');
    expect(params.get('languages')).toBe('English,Swahili');
    expect(params.get('verified')).toBe('true');
    expect(params.get('community')).toBe('community-1');
    expect(params.get('nearMe')).toBe('true');
    expect(params.get('sort')).toBe('active');
  });
});
