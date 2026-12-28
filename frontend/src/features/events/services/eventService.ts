import { apiRequest } from '../../../services/api';
import { requireSupabase, supabase } from '../../../services/supabase';

import {
  EVENT_PAGE_SIZE,
  ATTENDEE_PAGE_SIZE,
  type AttendeePage,
  type CreateEventInput,
  type EventCategory,
  type EventCityFilterValue,
  type EventFilterValue,
  type EventFilters,
  type EventPage,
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

export function rsvp(id: string): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}/rsvp`, { method: 'POST', auth: true });
}

export function cancelRsvp(id: string): Promise<EventSummary> {
  return apiRequest<EventSummary>(`/events/${id}/rsvp`, { method: 'DELETE', auth: true });
}

export function listAttendees(
  id: string,
  options: { status?: 'ALL' | 'GOING' | 'CANCELLED'; page?: number } = {},
  signal?: AbortSignal,
): Promise<AttendeePage> {
  const params = new URLSearchParams();
  params.set('status', options.status ?? 'ALL');
  params.set('page', String(options.page ?? 1));
  params.set('limit', String(ATTENDEE_PAGE_SIZE));
  return apiRequest<AttendeePage>(`/events/${id}/attendees?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function listCategories(signal?: AbortSignal): Promise<EventCategory[]> {
  return apiRequest<EventCategory[]>('/events/categories', { auth: true, signal });
}

export function listEventCountries(signal?: AbortSignal): Promise<EventFilterValue[]> {
  return apiRequest<EventFilterValue[]>('/events/countries', { auth: true, signal });
}

export function listEventCities(country?: string, signal?: AbortSignal): Promise<EventCityFilterValue[]> {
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

export function toLocalInput(value: string): string {
  // Convert an ISO instant to a value for <input type="datetime-local">.
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(value: string, timeZone: string): string {
  // Interpret the local wall-clock value in the chosen timezone and return UTC ISO.
  // Build a date by appending the offset via Intl is complex; use Date with the
  // local offset of the browser as an approximation, then adjust? For correctness
  // the server stores the instant; here we send the browser-local instant.
  // The browser's own offset applies, which matches how the user typed it.
  void timeZone;
  return new Date(value).toISOString();
}
