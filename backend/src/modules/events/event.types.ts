export const EVENT_FORMATS = ['PHYSICAL', 'ONLINE', 'HYBRID'] as const;
export type EventFormat = (typeof EVENT_FORMATS)[number];

export const EVENT_VISIBILITIES = ['PUBLIC', 'PRIVATE', 'COMMUNITY'] as const;
export type EventVisibility = (typeof EVENT_VISIBILITIES)[number];

export const EVENT_STATUSES = ['PUBLISHED', 'CANCELLED'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_SORTS = ['soonest', 'recent', 'dateAsc', 'dateDesc', 'popular', 'featured'] as const;
export type EventSort = (typeof EVENT_SORTS)[number];

export const RSVP_STATUSES = ['GOING', 'CANCELLED'] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

export const EVENT_REGISTRATION_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'WAITLISTED',
  'CANCELLED',
  'REJECTED',
] as const;
export type EventRegistrationStatus = (typeof EVENT_REGISTRATION_STATUSES)[number];

/** public.events as PostgREST returns it. online_meeting_url is never selected. */
export interface EventRow {
  id: string;
  title: string;
  description: string;
  category: string;
  format: EventFormat;
  visibility: EventVisibility;
  status: EventStatus;
  organizer_id: string;
  community_id: string | null;
  start_at: string;
  end_at: string;
  timezone: string;
  country: string | null;
  city: string | null;
  venue_name: string | null;
  venue_location: string | null;
  online_platform: string | null;
  joining_instructions: string | null;
  maximum_capacity: number | null;
  registration_deadline: string | null;
  registration_requires_approval: boolean;
  waitlist_enabled: boolean;
  is_featured: boolean;
  hidden_by_moderation: boolean;
  poster_path: string | null;
  cover_path: string | null;
  attendee_count: number;
  is_full: boolean;
  created_at: string;
  updated_at: string;
  cancelled_at: string | null;
  cancelled_by: string | null;
}

/** public.event_attendees as PostgREST returns it. */
export interface AttendeeRow {
  id: string;
  event_id: string;
  user_id: string;
  status: RsvpStatus;
  registration_status: EventRegistrationStatus;
  rsvp_at: string;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Row shape returned by public.list_event_attendees(). */
export interface AttendeeListRow {
  user_id: string;
  status: RsvpStatus;
  registration_status: EventRegistrationStatus;
  rsvp_at: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
}

export interface EventCategory {
  slug: string;
  name: string;
}

export interface EventPerson {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface EventCommunityRef {
  id: string;
  name: string;
  slug: string;
  visibility: 'PUBLIC' | 'PRIVATE';
}

export interface EventVenue {
  name: string;
  location: string;
  country: string;
  city: string;
}

export interface EventOnline {
  platform: string | null;
  /** Only for the organiser, a community manager or a confirmed attendee. */
  meetingUrl: string | null;
  joiningInstructions: string | null;
}

export interface EventViewer {
  isOrganizer: boolean;
  canManage: boolean;
  rsvpStatus: RsvpStatus | null;
  registrationStatus: EventRegistrationStatus | null;
  isFull: boolean;
  isSaved: boolean;
}

export interface EventSummary {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  format: EventFormat;
  visibility: EventVisibility;
  status: EventStatus;
  organizer: EventPerson;
  community: EventCommunityRef | null;
  startAt: string;
  endAt: string;
  timezone: string;
  country: string | null;
  city: string | null;
  venue: EventVenue | null;
  online: EventOnline;
  maximumCapacity: number | null;
  registrationDeadline: string | null;
  registrationRequiresApproval: boolean;
  waitlistEnabled: boolean;
  isFeatured: boolean;
  hiddenByModeration: boolean;
  attendeeCount: number;
  posterUrl: string | null;
  coverUrl: string | null;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  viewer: EventViewer;
}

export interface EventAnnouncement {
  id: string;
  eventId: string;
  title: string;
  body: string;
  createdAt: string;
  author: EventPerson;
}

export interface EventPage {
  items: EventSummary[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface AttendeeView {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  status: EventRegistrationStatus;
  rsvpAt: string;
}

export interface AttendeePage {
  items: AttendeeView[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface MyEventsView {
  organising: EventSummary[];
  attending: EventSummary[];
  pending: EventSummary[];
  waitlisted: EventSummary[];
  past: EventSummary[];
  cancelled: EventSummary[];
}

export interface EventFilterValue {
  value: string;
  label: string;
  count: number;
}

export interface EventCityFilterValue extends EventFilterValue {
  country: string | null;
}

export interface ListEventsOptions {
  term?: string;
  country?: string;
  city?: string;
  category?: string;
  format?: EventFormat;
  /** PUBLIC, COMMUNITY, PRIVATE (own only) or ALL (public plus own). */
  visibility?: EventVisibility | 'ALL';
  from?: string;
  to?: string;
  upcomingOnly: boolean;
  availableOnly: boolean;
  /** PUBLISHED (default), CANCELLED, or ANY for all statuses. */
  status?: EventStatus | 'ANY';
  communityId?: string;
  organizerId?: string;
  sort: EventSort;
  page: number;
  limit: number;
}

/** Every column except online_meeting_url, which needs a permission check. */
export const EVENT_COLUMNS = [
  'id',
  'title',
  'description',
  'category',
  'format',
  'visibility',
  'status',
  'organizer_id',
  'community_id',
  'start_at',
  'end_at',
  'timezone',
  'country',
  'city',
  'venue_name',
  'venue_location',
  'online_platform',
  'joining_instructions',
  'maximum_capacity',
  'registration_deadline',
  'registration_requires_approval',
  'waitlist_enabled',
  'is_featured',
  'hidden_by_moderation',
  'poster_path',
  'cover_path',
  'attendee_count',
  'is_full',
  'created_at',
  'updated_at',
  'cancelled_at',
  'cancelled_by',
].join(', ');

export const ATTENDEE_COLUMNS =
  'id, event_id, user_id, status, registration_status, rsvp_at, cancelled_at, created_at, updated_at';

export const POSTER_BUCKET = 'event-posters';
export const COVER_BUCKET = 'event-covers';
export const POSTER_MAX_BYTES = 4 * 1024 * 1024;
export const COVER_MAX_BYTES = 8 * 1024 * 1024;
