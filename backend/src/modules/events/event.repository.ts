import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import {
  ATTENDEE_COLUMNS,
  EVENT_COLUMNS,
  type AttendeeListRow,
  type AttendeeRow,
  type EventCategory,
  type EventFilterValue,
  type EventCityFilterValue,
  type EventRow,
  type ListEventsOptions,
} from './event.types.js';
import type { CreateEventInput } from './event.validation.js';

const NOT_READY = 'The event tables are not set up on the server yet. Apply migration 0058, then retry.';

export function eventError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The event request could not be completed',
  functionName?: string,
): AppError {
  if (error) {
    console.error('[events] database request failed', {
      function: functionName ?? null,
      code: error.code ?? null,
      message: error.message ?? null,
      details: error.details ?? null,
    });
  }
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    const target = functionName ? `database function ${functionName}` : 'a database function';
    return new AppError(
      503,
      'EVENT_RPC_UNRESOLVED',
      `The events API could not resolve ${target}. Apply migration 0058, refresh the Supabase schema cache, then retry.`,
    );
  }
  if (error?.code === 'PGRST204' || error?.code === '42703') {
    return new AppError(
      503,
      'EVENT_SCHEMA_OUTDATED',
      'The event database is missing a field required by this feature. Apply migration 0058, then retry.',
    );
  }
  if (error?.code === 'PGRST205' || error?.code === '42P01') {
    return new AppError(503, 'EVENT_TABLES_MISSING', NOT_READY);
  }
  return mapPhaseError(error, NOT_READY, new AppError(500, 'EVENT_STORE_ERROR', fallbackMessage));
}

async function callRpc<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw eventError(error, fallbackMessage, fn);
  return data as T;
}

// ------------------------------------------------------------------ reads

export async function listEvents(
  client: SupabaseClient,
  viewerId: string,
  options: ListEventsOptions,
): Promise<{ rows: EventRow[]; total: number }> {
  let query = client.from('events').select(EVENT_COLUMNS, { count: 'exact' });

  // Browse never widens to unlisted events. A PRIVATE filter shows only the
  // caller's own events; ALL means "public, community ones I may see, and mine".
  if (options.visibility === 'ALL') {
    query = query.or(
      ['visibility.eq.PUBLIC', 'visibility.eq.COMMUNITY', `organizer_id.eq.${viewerId}`].join(','),
    );
  } else if (options.visibility === 'PRIVATE') {
    query = query.eq('visibility', 'PRIVATE').eq('organizer_id', viewerId);
  } else {
    query = query.eq('visibility', options.visibility);
  }

  if (options.status && options.status !== 'ANY') {
    query = query.eq('status', options.status);
  }
  if (options.country) query = query.eq('country', options.country);
  if (options.city) query = query.eq('city', options.city);
  if (options.category) query = query.eq('category', options.category);
  if (options.format) query = query.eq('format', options.format);
  if (options.communityId) query = query.eq('community_id', options.communityId);
  if (options.organizerId) query = query.eq('organizer_id', options.organizerId);
  if (options.from) query = query.gte('start_at', options.from);
  if (options.to) query = query.lte('start_at', options.to);
  if (options.upcomingOnly) query = query.gte('start_at', new Date().toISOString());
  if (options.availableOnly) query = query.eq('is_full', false);

  if (options.term) {
    // Search by event text, category slug and organiser name/username.
    const like = `%${options.term}%`;
    const { data: organizerMatches } = await client
      .from('profiles')
      .select('user_id')
      .or(`full_name.ilike.${like},username.ilike.${like}`)
      .limit(50);
    const organizerIds = ((organizerMatches ?? []) as { user_id: string }[]).map(
      (row) => row.user_id,
    );
    const parts = [
      `title.ilike.${like}`,
      `description.ilike.${like}`,
      `city.ilike.${like}`,
      `country.ilike.${like}`,
      `venue_name.ilike.${like}`,
      `category.ilike.${like}`,
    ];
    if (organizerIds.length > 0) {
      parts.push(`organizer_id.in.(${organizerIds.join(',')})`);
    }
    query = query.or(parts.join(','));
  }

  switch (options.sort) {
    case 'recent':
      query = query.order('created_at', { ascending: false }).order('start_at', { ascending: true });
      break;
    case 'dateDesc':
      query = query.order('start_at', { ascending: false });
      break;
    case 'popular':
      query = query.order('attendee_count', { ascending: false }).order('start_at', { ascending: true });
      break;
    case 'featured':
      query = query.order('is_featured', { ascending: false }).order('start_at', { ascending: true });
      break;
    default:
      query = query.order('start_at', { ascending: true });
  }

  const from = (options.page - 1) * options.limit;
  const { data, error, count } = await query.range(from, from + options.limit - 1);
  if (error) throw eventError(error, 'The event list could not be loaded');

  return { rows: (data ?? []) as unknown as EventRow[], total: count ?? 0 };
}

export async function readSavedEventIds(
  client: SupabaseClient,
  userId: string,
  eventIds: string[],
): Promise<string[]> {
  if (eventIds.length === 0) return [];
  const { data, error } = await client
    .from('event_saved_items')
    .select('event_id')
    .eq('user_id', userId)
    .in('event_id', eventIds);
  if (error) {
    console.error('[events] saved items could not be loaded', { code: error.code });
    return [];
  }
  return ((data ?? []) as { event_id: string }[]).map((row) => row.event_id);
}

export async function saveEvent(
  client: SupabaseClient,
  userId: string,
  eventId: string,
): Promise<void> {
  const { error } = await client
    .from('event_saved_items')
    .upsert({ user_id: userId, event_id: eventId }, {
      onConflict: 'user_id,event_id',
      ignoreDuplicates: true,
    });
  if (error) throw eventError(error, 'The event could not be saved');
}

export async function unsaveEvent(
  client: SupabaseClient,
  userId: string,
  eventId: string,
): Promise<void> {
  const { error } = await client
    .from('event_saved_items')
    .delete()
    .eq('user_id', userId)
    .eq('event_id', eventId);
  if (error) throw eventError(error, 'The event could not be saved');
}

export async function readEvent(
  client: SupabaseClient,
  eventId: string,
): Promise<EventRow | null> {
  const { data, error } = await client
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('id', eventId)
    .maybeSingle();

  if (error) throw eventError(error, 'The event could not be loaded');
  return (data as EventRow | null) ?? null;
}

export async function readEventsByIds(
  client: SupabaseClient,
  ids: string[],
): Promise<EventRow[]> {
  if (ids.length === 0) return [];
  const { data, error } = await client.from('events').select(EVENT_COLUMNS).in('id', ids);
  if (error) throw eventError(error, 'The event list could not be loaded');
  return (data ?? []) as unknown as EventRow[];
}

/** The caller's own RSVP rows. RLS allows only own rows. */
export async function readMyAttendances(
  client: SupabaseClient,
  userId: string,
  eventIds?: string[],
): Promise<AttendeeRow[]> {
  let query = client.from('event_attendees').select(ATTENDEE_COLUMNS).eq('user_id', userId);
  if (eventIds && eventIds.length > 0) query = query.in('event_id', eventIds);
  const { data, error } = await query;
  if (error) throw eventError(error, 'Your RSVP could not be loaded');
  return (data ?? []) as AttendeeRow[];
}

export async function readCategories(client: SupabaseClient): Promise<EventCategory[]> {
  const { data, error } = await client
    .from('event_categories')
    .select('slug, name')
    .eq('is_active', true)
    .order('sort_order');
  if (error) throw eventError(error, 'The event categories could not be loaded');
  return (data ?? []) as EventCategory[];
}

export async function listCountries(client: SupabaseClient): Promise<EventFilterValue[]> {
  const data = await callRpc<{ country: string; event_count: number | string }[]>(
    client,
    'list_event_countries',
    {},
    'The country list could not be loaded',
  );
  return (data ?? []).map((row) => ({
    value: row.country,
    label: row.country,
    count: Number(row.event_count),
  }));
}

export async function listCities(
  client: SupabaseClient,
  country?: string,
): Promise<EventCityFilterValue[]> {
  const data = await callRpc<{ city: string; country: string | null; event_count: number | string }[]>(
    client,
    'list_event_cities',
    { p_country: country ?? null },
    'The city list could not be loaded',
  );
  return (data ?? []).map((row) => ({
    value: row.city,
    label: row.city,
    country: row.country,
    count: Number(row.event_count),
  }));
}

export async function listAttendees(
  client: SupabaseClient,
  eventId: string,
  page: number,
  limit: number,
): Promise<AttendeeListRow[]> {
  const data = await callRpc<AttendeeListRow[]>(
    client,
    'list_event_attendees',
    { p_event: eventId, p_limit: limit, p_offset: (page - 1) * limit },
    'The attendee list could not be loaded',
  );
  return data ?? [];
}

/**
 * The private meeting link. The function refuses anyone who is not a manager or
 * a GOING attendee, so a null result simply means "not for you".
 */
export async function readMeetingLink(
  client: SupabaseClient,
  eventId: string,
): Promise<string | null> {
  const { data, error } = await client.rpc('event_meeting_link', { p_event: eventId });
  if (error) {
    if (error.code === '42501' || error.message?.includes('FORBIDDEN')) return null;
    throw eventError(error, 'The meeting link could not be loaded', 'event_meeting_link');
  }
  return (data as string | null) ?? null;
}

/** Organiser profiles, in one query. A hidden profile returns no row. */
export async function readProfiles(
  client: SupabaseClient,
  userIds: string[],
): Promise<
  {
    user_id: string;
    full_name: string | null;
    username: string | null;
    avatar_path: string | null;
  }[]
> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return [];
  const { data, error } = await client
    .from('profiles')
    .select('user_id, full_name, username, avatar_path')
    .in('user_id', unique);
  if (error) throw eventError(error, 'The organiser could not be loaded');
  return (data ?? []) as {
    user_id: string;
    full_name: string | null;
    username: string | null;
    avatar_path: string | null;
  }[];
}

export async function readCommunities(
  client: SupabaseClient,
  ids: string[],
): Promise<{ id: string; name: string; slug: string; visibility: 'PUBLIC' | 'PRIVATE' }[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return [];
  const { data, error } = await client
    .from('communities')
    .select('id, name, slug, visibility')
    .in('id', unique);
  if (error) throw eventError(error, 'The community could not be loaded');
  return (data ?? []) as { id: string; name: string; slug: string; visibility: 'PUBLIC' | 'PRIVATE' }[];
}

/** The caller's own membership rows, used to decide community event rights. */
export async function readMyCommunityRoles(
  client: SupabaseClient,
  userId: string,
  communityIds: string[],
): Promise<{ community_id: string; role: 'OWNER' | 'ORGANISER' | 'MEMBER'; status: string }[]> {
  const unique = [...new Set(communityIds.filter(Boolean))];
  if (unique.length === 0) return [];
  const { data, error } = await client
    .from('community_memberships')
    .select('community_id, role, status')
    .eq('user_id', userId)
    .in('community_id', unique);
  if (error) throw eventError(error, 'Your community role could not be loaded');
  return (data ?? []) as { community_id: string; role: 'OWNER' | 'ORGANISER' | 'MEMBER'; status: string }[];
}

// ------------------------------------------------------------- mutations

export async function createEvent(
  client: SupabaseClient,
  input: CreateEventInput,
): Promise<EventRow> {
  return callRpc<EventRow>(
    client,
    'create_event',
    {
      p_title: input.title,
      p_description: input.description,
      p_category: input.category,
      p_format: input.format,
      p_visibility: input.visibility,
      p_community: input.communityId ?? null,
      p_start_at: input.startAt,
      p_end_at: input.endAt,
      p_timezone: input.timezone,
      p_country: input.country ?? null,
      p_city: input.city ?? null,
      p_venue_name: input.venueName ?? null,
      p_venue_location: input.venueLocation ?? null,
      p_online_platform: input.onlinePlatform ?? null,
      p_online_meeting_url: input.onlineMeetingUrl ?? null,
      p_joining_instructions: input.joiningInstructions ?? null,
      p_maximum_capacity: input.maximumCapacity ?? null,
      p_registration_deadline: input.registrationDeadline ?? null,
      p_registration_requires_approval: input.registrationRequiresApproval ?? false,
      p_waitlist_enabled: input.waitlistEnabled ?? true,
    },
    'The event could not be created',
  );
}

export async function updateEvent(
  client: SupabaseClient,
  eventId: string,
  patch: Record<string, unknown>,
): Promise<EventRow | null> {
  const { data, error } = await client
    .from('events')
    .update(patch)
    .eq('id', eventId)
    .select(EVENT_COLUMNS)
    .maybeSingle();

  if (error) throw eventError(error, 'The event could not be updated');
  return (data as EventRow | null) ?? null;
}

export async function cancelEvent(client: SupabaseClient, eventId: string): Promise<EventRow> {
  return callRpc<EventRow>(client, 'cancel_event', { p_event: eventId }, 'The event could not be cancelled');
}

export async function rsvpEvent(client: SupabaseClient, eventId: string): Promise<AttendeeRow> {
  return callRpc<AttendeeRow>(client, 'rsvp_event', { p_event: eventId }, 'Your RSVP could not be saved');
}

export async function cancelRsvp(client: SupabaseClient, eventId: string): Promise<AttendeeRow> {
  return callRpc<AttendeeRow>(
    client,
    'cancel_rsvp',
    { p_event: eventId },
    'Your RSVP could not be cancelled',
  );
}

export async function reviewRegistration(
  client: SupabaseClient,
  eventId: string,
  userId: string,
  decision: 'APPROVE' | 'REJECT',
): Promise<AttendeeRow> {
  return callRpc<AttendeeRow>(
    client,
    'review_event_registration',
    { p_event: eventId, p_user: userId, p_decision: decision },
    'The registration could not be reviewed',
  );
}

export async function listAnnouncements(
  client: SupabaseClient,
  eventId: string,
): Promise<{ id: string; event_id: string; author_id: string; title: string; body: string; created_at: string }[]> {
  const { data, error } = await client
    .from('event_announcements')
    .select('id, event_id, author_id, title, body, created_at')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  if (error) throw eventError(error, 'The announcements could not be loaded');
  return (data ?? []) as { id: string; event_id: string; author_id: string; title: string; body: string; created_at: string }[];
}

export async function createAnnouncement(
  client: SupabaseClient,
  eventId: string,
  title: string,
  body: string,
): Promise<{ id: string; event_id: string; author_id: string; title: string; body: string; created_at: string }> {
  return callRpc(
    client,
    'create_event_announcement',
    { p_event: eventId, p_title: title, p_body: body },
    'The announcement could not be created',
  );
}

export async function removeStorageObject(
  client: SupabaseClient,
  bucket: string,
  path: string,
): Promise<void> {
  const { error } = await client.storage.from(bucket).remove([path]);
  if (error) {
    // The row is already correct. A leftover object is a clean-up task.
    console.error('[events] could not remove image', { bucket, message: error.message });
  }
}
