import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError, signPaths } from '../../utils/supabaseErrors.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './event.repository.js';
import {
  triggerEventAnnouncement,
  triggerEventCancelled,
  triggerEventCreated,
  triggerEventRegistrationPending,
  triggerEventRegistrationReviewed,
  triggerEventRegistrationWaitlisted,
  triggerEventRsvpCancelled,
  triggerEventRsvpConfirmed,
  triggerEventUpdated,
} from '../notifications/services/notificationTriggers.service.js';
import {
  COVER_BUCKET,
  POSTER_BUCKET,
  type AttendeePage,
  type AttendeeRow,
  type EventAnnouncement,
  type EventCategory,
  type EventCommunityRef,
  type EventPage,
  type EventPerson,
  type EventRow,
  type EventSummary,
  type EventViewer,
  type EventRegistrationStatus,
  type MyEventsView,
  type RsvpStatus,
} from './event.types.js';
import {
  eventShapeProblems,
  type AttendeesQuery,
  type CreateEventInput,
  type EventAnnouncementInput,
  type EventImageInput,
  type EventQuery,
  type UpdateEventInput,
} from './event.validation.js';

const DEFAULT_NAME = 'Diaspora member';

interface ProfileRef {
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
}

interface BuildContext {
  categories: Map<string, EventCategory>;
  profiles: Map<string, ProfileRef>;
  communities: Map<string, EventCommunityRef>;
  roles: Map<string, string>;
  avatars: Map<string, string>;
  posters: Map<string, string>;
  covers: Map<string, string>;
  rsvps: Map<string, { status: RsvpStatus; registrationStatus: EventRegistrationStatus }>;
  saved: Set<string>;
}

function categoryOf(slug: string, categories: Map<string, EventCategory>): EventCategory {
  return categories.get(slug) ?? { slug, name: slug };
}

function canManageRow(row: EventRow, viewerId: string, ctx: BuildContext): boolean {
  if (row.organizer_id === viewerId) return true;
  if (!row.community_id) return false;
  if (ctx.roles.get(row.community_id) !== 'APPROVED') return false;
  const role = ctx.roles.get(row.community_id);
  return role === 'OWNER' || role === 'ORGANISER' || role === 'MEMBER';
}

/**
 * Community management needs the role, not just membership. readMyCommunityRoles
 * returns role and status separately, so this checks the pair from the map that
 * loadContext builds: "OWNER:APPROVED" style keys are not used; instead the two
 * maps are consulted here.
 */
function communityRoleOf(ctx: BuildContext, communityId: string | null): string | null {
  if (!communityId) return null;
  const value = ctx.roles.get(communityId);
  return value ?? null;
}

function isManagerOfRow(row: EventRow, viewerId: string, ctx: BuildContext): boolean {
  if (row.organizer_id === viewerId) return true;
  const role = communityRoleOf(ctx, row.community_id);
  return role === 'OWNER' || role === 'ORGANISER';
}

async function loadContext(
  client: SupabaseClient,
  viewer: AuthenticatedUser,
  rows: EventRow[],
): Promise<BuildContext> {
  const communityIds = rows
    .map((row) => row.community_id)
    .filter((id): id is string => Boolean(id));
  const organizerIds = rows.map((row) => row.organizer_id);

  const [categories, profiles, communities, roles, attendances, savedIds] = await Promise.all([
    repository.readCategories(client),
    repository.readProfiles(client, organizerIds),
    repository.readCommunities(client, communityIds),
    repository.readMyCommunityRoles(client, viewer.id, communityIds),
    repository.readMyAttendances(
      client,
      viewer.id,
      rows.map((row) => row.id),
    ),
    repository.readSavedEventIds(
      client,
      viewer.id,
      rows.map((row) => row.id),
    ),
  ]);

  const [avatars, posters, covers] = await Promise.all([
    signPaths(
      client,
      'profile-avatars',
      profiles.map((profile) => profile.avatar_path),
    ),
    signPaths(
      client,
      POSTER_BUCKET,
      rows.map((row) => row.poster_path),
    ),
    signPaths(
      client,
      COVER_BUCKET,
      rows.map((row) => row.cover_path),
    ),
  ]);

  const roleMap = new Map<string, string>();
  for (const membership of roles) {
    if (membership.status !== 'APPROVED') continue;
    roleMap.set(membership.community_id, membership.role);
  }

  return {
    categories: new Map(categories.map((category) => [category.slug, category])),
    profiles: new Map(profiles.map((profile) => [profile.user_id, profile])),
    communities: new Map(communities.map((community) => [community.id, community])),
    roles: roleMap,
    avatars,
    posters,
    covers,
    rsvps: new Map(
      attendances.map(
        (attendance) =>
          [
            attendance.event_id,
            { status: attendance.status, registrationStatus: attendance.registration_status },
          ] as const,
      ),
    ),
    saved: new Set(savedIds),
  };
}

function toSummary(row: EventRow, viewer: AuthenticatedUser, ctx: BuildContext): EventSummary {
  const profile = ctx.profiles.get(row.organizer_id);
  const organizer: EventPerson = {
    userId: row.organizer_id,
    displayName: profile?.full_name ?? profile?.username ?? DEFAULT_NAME,
    username: profile?.username ?? null,
    avatarUrl: profile?.avatar_path ? (ctx.avatars.get(profile.avatar_path) ?? null) : null,
  };

  const community = row.community_id ? (ctx.communities.get(row.community_id) ?? null) : null;
  const managed = isManagerOfRow(row, viewer.id, ctx);

  const venue =
    row.venue_name && row.venue_location && row.country && row.city
      ? {
          name: row.venue_name,
          location: row.venue_location,
          country: row.country,
          city: row.city,
        }
      : null;

  const mine = ctx.rsvps.get(row.id);
  const viewerState: EventViewer = {
    isOrganizer: row.organizer_id === viewer.id,
    canManage: managed,
    rsvpStatus: mine && mine.registrationStatus === 'CONFIRMED' ? mine.status : null,
    registrationStatus: mine?.registrationStatus ?? null,
    isFull: row.is_full,
    isSaved: ctx.saved.has(row.id),
  };

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: categoryOf(row.category, ctx.categories),
    format: row.format,
    visibility: row.visibility,
    status: row.status,
    organizer,
    community,
    startAt: row.start_at,
    endAt: row.end_at,
    timezone: row.timezone,
    country: row.country,
    city: row.city,
    venue,
    // The link and the instructions never appear in a list. getEvent adds them
    // for a manager or a GOING attendee only.
    online: { platform: row.online_platform, meetingUrl: null, joiningInstructions: null },
    maximumCapacity: row.maximum_capacity,
    registrationDeadline: row.registration_deadline,
    registrationRequiresApproval: row.registration_requires_approval,
    waitlistEnabled: row.waitlist_enabled,
    isFeatured: row.is_featured,
    hiddenByModeration: row.hidden_by_moderation,
    attendeeCount: Number(row.attendee_count),
    posterUrl: row.poster_path ? (ctx.posters.get(row.poster_path) ?? null) : null,
    coverUrl: row.cover_path ? (ctx.covers.get(row.cover_path) ?? null) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    cancelledAt: row.cancelled_at,
    viewer: viewerState,
  };
}

function pageOf(items: EventSummary[], page: number, limit: number, total: number): EventPage {
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

// ------------------------------------------------------------------ reads

export async function listEvents(
  viewer: AuthenticatedUser,
  query: EventQuery,
): Promise<EventPage> {
  const client = createUserClient(viewer.accessToken);
  const result = await repository.listEvents(client, viewer.id, {
    term: query.q,
    country: query.country,
    city: query.city,
    category: query.category,
    format: query.format,
    visibility: query.visibility,
    from: query.from,
    to: query.to,
    upcomingOnly: query.upcoming === 'true',
    availableOnly: query.available === 'true',
    status: 'PUBLISHED',
    communityId: query.community,
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });

  const ctx = await loadContext(client, viewer, result.rows);
  return pageOf(
    result.rows.map((row) => toSummary(row, viewer, ctx)),
    query.page,
    query.limit,
    result.total,
  );
}

export async function getEvent(
  viewer: AuthenticatedUser,
  eventId: string,
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.readEvent(client, eventId);
  if (!row) throw AppError.notFound('That event was not found');

  const ctx = await loadContext(client, viewer, [row]);
  const summary = toSummary(row, viewer, ctx);

  if (summary.viewer.canManage || summary.viewer.registrationStatus === 'CONFIRMED') {
    const link = await repository.readMeetingLink(client, eventId);
    return {
      ...summary,
      online: {
        platform: row.online_platform,
        meetingUrl: link,
        joiningInstructions: row.joining_instructions,
      },
    };
  }

  return summary;
}

export async function listMyEvents(viewer: AuthenticatedUser): Promise<MyEventsView> {
  const client = createUserClient(viewer.accessToken);

  const [organisingPage, cancelledPage, attendances] = await Promise.all([
    repository.listEvents(client, viewer.id, {
      upcomingOnly: false,
      availableOnly: false,
      status: 'PUBLISHED',
      organizerId: viewer.id,
      sort: 'dateAsc',
      page: 1,
      limit: 50,
      visibility: 'ALL',
    }),
    repository.listEvents(client, viewer.id, {
      upcomingOnly: false,
      availableOnly: false,
      status: 'CANCELLED',
      organizerId: viewer.id,
      sort: 'dateDesc',
      page: 1,
      limit: 50,
      visibility: 'ALL',
    }),
    repository.readMyAttendances(client, viewer.id),
  ]);

  const idsFor = (status: EventRegistrationStatus) =>
    attendances
      .filter((attendance) => attendance.registration_status === status)
      .map((attendance) => attendance.event_id);

  const [confirmedRows, pendingRows, waitlistedRows] = await Promise.all([
    repository.readEventsByIds(client, idsFor('CONFIRMED')),
    repository.readEventsByIds(client, idsFor('PENDING')),
    repository.readEventsByIds(client, idsFor('WAITLISTED')),
  ]);
  const now = Date.now();

  const allRows = [
    ...organisingPage.rows,
    ...cancelledPage.rows,
    ...confirmedRows,
    ...pendingRows,
    ...waitlistedRows,
  ];
  const ctx = await loadContext(client, viewer, allRows);

  const attending = confirmedRows
    .filter((row) => Date.parse(row.end_at) >= now)
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))
    .map((row) => toSummary(row, viewer, ctx));

  const past = confirmedRows
    .filter((row) => Date.parse(row.end_at) < now)
    .sort((a, b) => Date.parse(b.start_at) - Date.parse(a.start_at))
    .map((row) => toSummary(row, viewer, ctx));

  return {
    organising: organisingPage.rows.map((row) => toSummary(row, viewer, ctx)),
    attending,
    pending: pendingRows.map((row) => toSummary(row, viewer, ctx)),
    waitlisted: waitlistedRows.map((row) => toSummary(row, viewer, ctx)),
    past,
    cancelled: cancelledPage.rows.map((row) => toSummary(row, viewer, ctx)),
  };
}

export async function listCommunityEvents(
  viewer: AuthenticatedUser,
  communityId: string,
  query: EventQuery,
): Promise<EventPage> {
  const client = createUserClient(viewer.accessToken);
  const [community] = await repository.readCommunities(client, [communityId]);
  if (!community) throw AppError.notFound('That community was not found');

  const result = await repository.listEvents(client, viewer.id, {
    term: query.q,
    category: query.category,
    format: query.format,
    // RLS still hides community events from non-members.
    visibility: 'ALL',
    upcomingOnly: query.upcoming === 'true',
    availableOnly: query.available === 'true',
    status: 'PUBLISHED',
    communityId,
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });

  const ctx = await loadContext(client, viewer, result.rows);
  return pageOf(
    result.rows.map((row) => toSummary(row, viewer, ctx)),
    query.page,
    query.limit,
    result.total,
  );
}

export async function listAttendees(
  viewer: AuthenticatedUser,
  eventId: string,
  query: AttendeesQuery,
): Promise<AttendeePage> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.readEvent(client, eventId);
  if (!row) throw AppError.notFound('That event was not found');

  const ctx = await loadContext(client, viewer, [row]);
  if (!isManagerOfRow(row, viewer.id, ctx)) {
    throw AppError.forbidden('Only the organiser and community organisers can see the attendee list');
  }

  const rows = await repository.listAttendees(client, eventId, query.page, query.limit);
  const filtered =
    query.status === 'ALL'
      ? rows
      : rows.filter((item) => item.registration_status === query.status);
  const avatars = await signPaths(
    client,
    'profile-avatars',
    filtered.map((item) => item.avatar_path),
  );

  return {
    items: filtered.map((item) => ({
      userId: item.user_id,
      displayName: item.full_name ?? item.username ?? DEFAULT_NAME,
      username: item.username,
      avatarUrl: item.avatar_path ? (avatars.get(item.avatar_path) ?? null) : null,
      country: item.country,
      city: item.city,
      occupation: item.occupation,
      status: item.registration_status,
      rsvpAt: item.rsvp_at,
    })),
    page: query.page,
    limit: query.limit,
    hasMore: rows.length === query.limit,
  };
}

export async function listCategories(viewer: AuthenticatedUser): Promise<EventCategory[]> {
  return repository.readCategories(createUserClient(viewer.accessToken));
}

export async function listCountries(viewer: AuthenticatedUser) {
  return repository.listCountries(createUserClient(viewer.accessToken));
}

export async function listCities(viewer: AuthenticatedUser, country?: string) {
  return repository.listCities(createUserClient(viewer.accessToken), country);
}

// ------------------------------------------------------------- mutations

export async function createEvent(
  viewer: AuthenticatedUser,
  input: CreateEventInput,
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.createEvent(client, input);
  await triggerEventCreated({
    eventId: row.id,
    title: row.title,
    communityId: row.community_id,
    organizerId: row.organizer_id,
  });
  const ctx = await loadContext(client, viewer, [row]);
  return toSummary(row, viewer, ctx);
}

const PATCH_FIELDS: Record<string, keyof UpdateEventInput> = {
  title: 'title',
  description: 'description',
  category: 'category',
  format: 'format',
  visibility: 'visibility',
  communityId: 'communityId',
  startAt: 'startAt',
  endAt: 'endAt',
  timezone: 'timezone',
  country: 'country',
  city: 'city',
  venueName: 'venueName',
  venueLocation: 'venueLocation',
  onlinePlatform: 'onlinePlatform',
  onlineMeetingUrl: 'onlineMeetingUrl',
  joiningInstructions: 'joiningInstructions',
  maximumCapacity: 'maximumCapacity',
  registrationDeadline: 'registrationDeadline',
  registrationRequiresApproval: 'registrationRequiresApproval',
  waitlistEnabled: 'waitlistEnabled',
};

const MATERIAL_EVENT_COLUMNS = [
  'title',
  'start_at',
  'end_at',
  'venue_name',
  'venue_location',
  'country',
  'city',
  'format',
  'visibility',
];

function shortHash(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(16);
}

const COLUMN_NAMES: Record<string, string> = {
  communityId: 'community_id',
  startAt: 'start_at',
  endAt: 'end_at',
  venueName: 'venue_name',
  venueLocation: 'venue_location',
  onlinePlatform: 'online_platform',
  onlineMeetingUrl: 'online_meeting_url',
  joiningInstructions: 'joining_instructions',
  maximumCapacity: 'maximum_capacity',
  registrationDeadline: 'registration_deadline',
  registrationRequiresApproval: 'registration_requires_approval',
  waitlistEnabled: 'waitlist_enabled',
};

export async function updateEvent(
  viewer: AuthenticatedUser,
  eventId: string,
  input: UpdateEventInput,
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.readEvent(client, eventId);
  if (!row) throw AppError.notFound('That event was not found');

  const ctx = await loadContext(client, viewer, [row]);
  if (!isManagerOfRow(row, viewer.id, ctx)) {
    throw AppError.forbidden('Only the organiser and community organisers can change this event');
  }

  const next = {
    format: input.format ?? row.format,
    visibility: input.visibility ?? row.visibility,
    communityId:
      input.communityId === undefined ? row.community_id : (input.communityId ?? undefined),
    startAt: input.startAt ?? row.start_at,
    endAt: input.endAt ?? row.end_at,
    registrationDeadline:
      input.registrationDeadline === undefined
        ? row.registration_deadline
        : input.registrationDeadline,
    venueName: input.venueName === undefined ? row.venue_name : input.venueName,
    venueLocation: input.venueLocation === undefined ? row.venue_location : input.venueLocation,
    country: input.country === undefined ? row.country : input.country,
    city: input.city === undefined ? row.city : input.city,
    onlineMeetingUrl: input.onlineMeetingUrl === undefined ? undefined : input.onlineMeetingUrl,
  };

  // The stored row cannot tell us the meeting link (it is not selected), so a
  // format change is validated against what the client sent or the current
  // platform value. A missing link on an online event is caught by the database
  // constraint as a second check.
  const problems = eventShapeProblems({
    ...next,
    onlineMeetingUrl: next.onlineMeetingUrl ?? (row.online_platform ? 'stored' : undefined),
  });
  if (problems.length > 0) {
    throw AppError.badRequest('VALIDATION_ERROR', 'Some fields are not valid', problems);
  }

  if (next.communityId !== row.community_id) {
    const role = next.communityId ? ctx.roles.get(next.communityId) : undefined;
    if (next.communityId && role !== 'OWNER' && role !== 'ORGANISER') {
      throw AppError.forbidden('Only an organiser of that community can attach its events');
    }
  }

  if (
    input.maximumCapacity !== undefined &&
    input.maximumCapacity !== null &&
    input.maximumCapacity < Number(row.attendee_count)
  ) {
    throw AppError.badRequest(
      'CAPACITY_TOO_LOW',
      `The capacity cannot be lower than the ${row.attendee_count} attendees already going`,
    );
  }

  const patch: Record<string, unknown> = {};
  for (const [inputKey, inputField] of Object.entries(PATCH_FIELDS)) {
    const value = input[inputField];
    if (value === undefined) continue;
    patch[COLUMN_NAMES[inputKey] ?? inputKey] = value;
  }

  if (Object.keys(patch).length === 0) {
    throw AppError.badRequest('NOTHING_TO_UPDATE', 'There is nothing to update');
  }

  const updated = await repository.updateEvent(client, eventId, patch);
  if (!updated) {
    throw AppError.forbidden('Only the organiser and community organisers can change this event');
  }

  const summary = await getEvent(viewer, eventId);

  const before = row as unknown as Record<string, unknown>;
  const materialChanged = MATERIAL_EVENT_COLUMNS.some(
    (column) => column in patch && patch[column] !== before[column],
  );
  if (materialChanged) {
    const state = [
      summary.title,
      summary.startAt,
      summary.endAt,
      summary.venue?.name ?? '',
      summary.venue?.location ?? '',
      summary.country ?? '',
      summary.city ?? '',
      summary.format,
      summary.visibility,
    ].join('|');
    await triggerEventUpdated({
      eventId,
      title: summary.title,
      communityId: summary.community?.id ?? null,
      actorId: viewer.id,
      stateKey: shortHash(state),
    });
  }

  return summary;
}

export async function cancelEvent(
  viewer: AuthenticatedUser,
  eventId: string,
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const before = await repository.readEvent(client, eventId);
  await repository.cancelEvent(client, eventId);
  const summary = await getEvent(viewer, eventId);
  if (before) {
    await triggerEventCancelled({
      eventId,
      title: before.title,
      communityId: before.community_id,
      actorId: viewer.id,
    });
  }
  return summary;
}

export async function rsvp(viewer: AuthenticatedUser, eventId: string): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const attendee = await repository.rsvpEvent(client, eventId);
  const summary = await getEvent(viewer, eventId);
  if (attendee.registration_status === 'CONFIRMED') {
    await triggerEventRsvpConfirmed({
      eventId,
      title: summary.title,
      communityId: summary.community?.id ?? null,
      userId: viewer.id,
      rsvpAt: attendee.rsvp_at,
    });
  } else if (attendee.registration_status === 'PENDING') {
    await triggerEventRegistrationPending({
      eventId,
      title: summary.title,
      userId: viewer.id,
      rsvpAt: attendee.rsvp_at,
    });
  } else if (attendee.registration_status === 'WAITLISTED') {
    await triggerEventRegistrationWaitlisted({
      eventId,
      title: summary.title,
      userId: viewer.id,
      rsvpAt: attendee.rsvp_at,
    });
  }
  return summary;
}

export async function reviewRegistration(
  viewer: AuthenticatedUser,
  eventId: string,
  userId: string,
  decision: 'APPROVE' | 'REJECT',
): Promise<AttendeeRow> {
  const client = createUserClient(viewer.accessToken);
  const row = await requireManager(client, viewer, eventId);
  const attendee = await repository.reviewRegistration(client, eventId, userId, decision);
  await triggerEventRegistrationReviewed({
    eventId,
    title: row.title,
    userId,
    decision: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
    reviewedAt: attendee.updated_at,
  });
  return attendee;
}

export async function listAnnouncements(
  viewer: AuthenticatedUser,
  eventId: string,
): Promise<EventAnnouncement[]> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.readEvent(client, eventId);
  if (!row) throw AppError.notFound('That event was not found');

  const ctx = await loadContext(client, viewer, [row]);
  const visible =
    isManagerOfRow(row, viewer.id, ctx) ||
    ctx.rsvps.get(eventId)?.registrationStatus === 'CONFIRMED';
  if (!visible) {
    throw AppError.forbidden('Only the organiser and confirmed attendees can see announcements');
  }

  const announcements = await repository.listAnnouncements(client, eventId);
  const profiles = await repository.readProfiles(client, [
    ...new Set(announcements.map((item) => item.author_id)),
  ]);
  const avatars = await signPaths(
    client,
    'profile-avatars',
    profiles.map((profile) => profile.avatar_path),
  );
  const byId = new Map(profiles.map((profile) => [profile.user_id, profile]));

  return announcements.map((item) => {
    const profile = byId.get(item.author_id);
    return {
      id: item.id,
      eventId: item.event_id,
      title: item.title,
      body: item.body,
      createdAt: item.created_at,
      author: {
        userId: item.author_id,
        displayName: profile?.full_name ?? profile?.username ?? DEFAULT_NAME,
        username: profile?.username ?? null,
        avatarUrl:
          profile?.avatar_path ? (avatars.get(profile.avatar_path) ?? null) : null,
      },
    };
  });
}

export async function createAnnouncement(
  viewer: AuthenticatedUser,
  eventId: string,
  input: EventAnnouncementInput,
): Promise<EventAnnouncement> {
  const client = createUserClient(viewer.accessToken);
  const row = await requireManager(client, viewer, eventId);
  const created = await repository.createAnnouncement(client, eventId, input.title, input.body);
  await triggerEventAnnouncement({
    eventId,
    title: row.title,
    announcementTitle: created.title,
    actorId: viewer.id,
    announcementId: created.id,
  });
  const [profile] = await repository.readProfiles(client, [viewer.id]);
  const avatars = await signPaths(client, 'profile-avatars', [profile?.avatar_path]);
  return {
    id: created.id,
    eventId: created.event_id,
    title: created.title,
    body: created.body,
    createdAt: created.created_at,
    author: {
      userId: viewer.id,
      displayName: profile?.full_name ?? profile?.username ?? DEFAULT_NAME,
      username: profile?.username ?? null,
      avatarUrl:
        profile?.avatar_path ? (avatars.get(profile.avatar_path) ?? null) : null,
    },
  };
}

export async function cancelRsvp(
  viewer: AuthenticatedUser,
  eventId: string,
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const attendee = await repository.cancelRsvp(client, eventId);
  const summary = await getEvent(viewer, eventId);
  await triggerEventRsvpCancelled({
    eventId,
    title: summary.title,
    communityId: summary.community?.id ?? null,
    userId: viewer.id,
    cancelledAt: attendee.cancelled_at ?? new Date().toISOString(),
  });
  return summary;
}

function assertEventImagePath(eventId: string, path: string): string {
  const trimmed = path.trim();
  const pattern = new RegExp(`^${eventId}/[A-Za-z0-9._-]+$`);
  if (!pattern.test(trimmed)) {
    throw AppError.badRequest('INVALID_IMAGE_PATH', 'That image does not belong to this event');
  }
  return trimmed;
}

async function requireManager(
  client: SupabaseClient,
  viewer: AuthenticatedUser,
  eventId: string,
): Promise<EventRow> {
  const row = await repository.readEvent(client, eventId);
  if (!row) throw AppError.notFound('That event was not found');
  const ctx = await loadContext(client, viewer, [row]);
  if (!isManagerOfRow(row, viewer.id, ctx)) {
    throw AppError.forbidden('Only the organiser and community organisers can change event images');
  }
  return row;
}

export async function setEventImage(
  viewer: AuthenticatedUser,
  eventId: string,
  input: EventImageInput,
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const path = assertEventImagePath(eventId, input.path);
  const row = await requireManager(client, viewer, eventId);

  const patch =
    input.kind === 'poster' ? { poster_path: path } : { cover_path: path };
  const updated = await repository.updateEvent(client, eventId, patch);
  if (!updated) throw AppError.forbidden('Only the organiser can change event images');

  const bucket = input.kind === 'poster' ? POSTER_BUCKET : COVER_BUCKET;
  const previous = input.kind === 'poster' ? row.poster_path : row.cover_path;
  if (previous && previous !== path) {
    await repository.removeStorageObject(client, bucket, previous);
  }

  return getEvent(viewer, eventId);
}

export async function removeEventImage(
  viewer: AuthenticatedUser,
  eventId: string,
  kind: 'poster' | 'cover',
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const row = await requireManager(client, viewer, eventId);

  const patch = kind === 'poster' ? { poster_path: null } : { cover_path: null };
  const updated = await repository.updateEvent(client, eventId, patch);
  if (!updated) throw AppError.forbidden('Only the organiser can change event images');

  const bucket = kind === 'poster' ? POSTER_BUCKET : COVER_BUCKET;
  const previous = kind === 'poster' ? row.poster_path : row.cover_path;
  if (previous) await repository.removeStorageObject(client, bucket, previous);

  return getEvent(viewer, eventId);
}

export async function setEventSaved(
  viewer: AuthenticatedUser,
  eventId: string,
  saved: boolean,
): Promise<EventSummary> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.readEvent(client, eventId);
  if (!row) throw AppError.notFound('That event was not found');
  if (saved) await repository.saveEvent(client, viewer.id, eventId);
  else await repository.unsaveEvent(client, viewer.id, eventId);
  return getEvent(viewer, eventId);
}

export { mapPhaseError };
