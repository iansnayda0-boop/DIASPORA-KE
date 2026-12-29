import { apiRequest } from '../../../services/api';
import { requireSupabase, supabase } from '../../../services/supabase';
import {
  EVENT_PAGE_SIZE,
  ATTENDEE_PAGE_SIZE,
  type AttendeePage,
  type CreateEventInput,
  type EventAnnouncement,
  type EventCategory,
  type EventCityFilterValue,
  type EventFilterValue,
  type EventFilters,
  type EventPage,
  type EventRegistrationStatus,
  type EventSummary,
  type MyEventsView,
  type UpdateEventInput,
} from '../types';

export function eventQuery(filters: EventFilters, limit = EVENT_PAGE_SIZE): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.country) params.set('country', filters.country);
  if (filters.city) params.set('city', filters.city);
  if (filters.category) params.set('category', filters.category);
  if (filters.format) params.set('format', filters.format);
  if (filters.visibility) params.set('visibility', filters.visibility);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.upcoming === false) params.set('upcoming', 'false');
  if (filters.available) params.set('available', 'true');
  if (filters.community) params.set('community', filters.community);
  if (filters.sort) params.set('sort', filters.sort);
  params.set('page', String(filters.page ?? 1));
  params.set('limit', String(limit));
  return params.toString();
}

export function listEvents(filters: EventFilters, signal?: AbortSignal): Promise<EventPage> {
  return apiRequest<EventPage>(`/events?${eventQuery(filters)}`, { auth: true, signal });
}

export function getEvent(id: string, signal?: AbortSignal): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}`, { auth: true, signal });
}

export function listMyEvents(signal?: AbortSignal): Promise<MyEventsView> {
  return apiRequest<MyEventsView>('/events/me', { auth: true, signal });
}

export function listCommunityEvents(
  communityId: string,
  filters: EventFilters,
  signal?: AbortSignal,
): Promise<EventPage> {
  return apiRequest<EventPage>(`/communities/${communityId}/events?${eventQuery(filters)}`, {
    auth: true,
    signal,
  });
}

export function createEvent(input: CreateEventInput): Promise<EventSummary> {
  return apiRequest<EventSummary>('/events', { method: 'POST', body: input, auth: true });
}

export function updateEvent(id: string, input: UpdateEventInput): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}`, { method: 'PATCH', body: input, auth: true });
}

export function cancelEvent(id: string): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}/cancel`, { method: 'POST', auth: true });
}

export function rsvpEvent(id: string): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}/rsvp`, { method: 'POST', auth: true });
}

export function cancelRsvp(id: string): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}/rsvp`, { method: 'DELETE', auth: true });
}

export function saveEvent(id: string): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}/save`, { method: 'POST', auth: true });
}

export function unsaveEvent(id: string): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}/save`, { method: 'DELETE', auth: true });
}

export function listAttendees(
  id: string,
  status: EventRegistrationStatus | 'ALL' = 'ALL',
  page = 1,
  signal?: AbortSignal,
): Promise<AttendeePage> {
  const params = new URLSearchParams();
  params.set('status', status);
  params.set('page', String(page));
  params.set('limit', String(ATTENDEE_PAGE_SIZE));
  return apiRequest<AttendeePage>(`/events/${id}/attendees?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function reviewRegistration(
  id: string,
  userId: string,
  decision: 'APPROVE' | 'REJECT',
): Promise<unknown> {
  return apiRequest(`/events/${id}/registrations/${userId}/review`, {
    method: 'POST',
    body: { decision },
    auth: true,
  });
}

export function listAnnouncements(id: string, signal?: AbortSignal): Promise<EventAnnouncement[]> {
  return apiRequest<EventAnnouncement[]>(`/events/${id}/announcements`, { auth: true, signal });
}

export function createAnnouncement(
  id: string,
  input: { title: string; body: string },
): Promise<EventAnnouncement> {
  return apiRequest<EventAnnouncement>(`/events/${id}/announcements`, {
    method: 'POST',
    body: input,
    auth: true,
  });
}

export function listEventCategories(signal?: AbortSignal): Promise<EventCategory[]> {
  return apiRequest<EventCategory[]>('/events/categories', { auth: true, signal });
}

export function listEventCountries(signal?: AbortSignal): Promise<EventFilterValue[]> {
  return apiRequest<EventFilterValue[]>('/events/countries', { auth: true, signal });
}

export function listEventCities(
  country?: string,
  signal?: AbortSignal,
): Promise<EventCityFilterValue[]> {
  const query = country ? `?country=${encodeURIComponent(country)}` : '';
  return apiRequest<EventCityFilterValue[]>(`/events/cities${query}`, { auth: true, signal });
}

export const EVENT_IMAGE_RULES = {
  poster: { bucket: 'event-posters', maxBytes: 4 * 1024 * 1024 },
  cover: { bucket: 'event-covers', maxBytes: 8 * 1024 * 1024 },
} as const;

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
};

export function validateEventImage(kind: 'poster' | 'cover', file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) return 'Use a JPEG, PNG or WebP image.';
  const limit = kind === 'poster' ? 4 : 8;
  if (file.size > EVENT_IMAGE_RULES[kind].maxBytes) {
    return `The image is larger than ${limit} MB. Choose a smaller file.`;
  }
  return null;
}

export async function uploadEventImage(
  eventId: string,
  kind: 'poster' | 'cover',
  file: File,
): Promise<EventSummary> {
  requireSupabase();
  const problem = validateEventImage(kind, file);
  if (problem) throw new Error(problem);
  const { bucket } = EVENT_IMAGE_RULES[kind];
  const extension = EXTENSIONS[file.type] ?? 'bin';
  const path = `${eventId}/${kind}-${Date.now()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) {
    if (uploadError.message.toLowerCase().includes('row-level security')) {
      throw new Error('You are not allowed to change this event image.');
    }
    throw new Error('The image could not be uploaded. Please try again.');
  }
  try {
    return await apiRequest<EventSummary>(`/events/${eventId}/image`, {
      method: 'PUT',
      body: { kind, path },
      auth: true,
    });
  } catch (caught) {
    await supabase.storage.from(bucket).remove([path]);
    throw caught;
  }
}

export function removeEventImage(eventId: string, kind: 'poster' | 'cover'): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${eventId}/image?kind=${kind}`, {
    method: 'DELETE',
    auth: true,
  });
}

function zonedParts(date: Date, timeZone: string): Record<string, number> {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return values;
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convert an instant to a value for <input type="datetime-local"> in a chosen zone. */
export function toLocalInput(value: string, timeZone?: string): string {
  const date = new Date(value);
  if (!timeZone) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  const p = zonedParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month!)}-${pad(p.day!)}T${pad(p.hour!)}:${pad(p.minute!)}`;
}

/** Interpret a wall-clock value in an IANA time zone and return a UTC instant. */
export function fromLocalInput(value: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return new Date(value).toISOString();
  const guess = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  );
  // Two passes handle daylight-saving transitions.
  let offset = timeZoneOffsetMs(new Date(guess), timeZone);
  offset = timeZoneOffsetMs(new Date(guess - offset), timeZone);
  return new Date(guess - offset).toISOString();
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
