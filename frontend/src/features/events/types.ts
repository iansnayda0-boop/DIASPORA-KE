export type EventFormat = 'PHYSICAL' | 'ONLINE' | 'HYBRID';
export type EventVisibility = 'PUBLIC' | 'PRIVATE' | 'COMMUNITY';
export type EventStatus = 'PUBLISHED' | 'CANCELLED';
export type EventSort = 'soonest' | 'recent' | 'dateAsc' | 'dateDesc' | 'popular' | 'featured';
export type RsvpStatus = 'GOING' | 'CANCELLED';
export type EventRegistrationStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'WAITLISTED'
  | 'CANCELLED'
  | 'REJECTED';

export interface EventCategory { slug: string; name: string }
export interface EventPerson { userId: string; displayName: string; username: string | null; avatarUrl: string | null }
export interface EventCommunityRef { id: string; name: string; slug: string; visibility: 'PUBLIC' | 'PRIVATE' }
export interface EventVenue { name: string; location: string; country: string; city: string }
export interface EventOnline { platform: string | null; meetingUrl: string | null; joiningInstructions: string | null }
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

export interface EventPage { items: EventSummary[]; pagination: { page: number; limit: number; total: number; totalPages: number } }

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

export interface AttendeePage { items: AttendeeView[]; page: number; limit: number; hasMore: boolean }

export interface MyEventsView {
  organising: EventSummary[];
  attending: EventSummary[];
  pending: EventSummary[];
  waitlisted: EventSummary[];
  past: EventSummary[];
  cancelled: EventSummary[];
}

export interface EventFilterValue { value: string; label: string; count: number }
export interface EventCityFilterValue extends EventFilterValue { country: string | null }

export interface EventFilters {
  q?: string;
  country?: string;
  city?: string;
  category?: string;
  format?: EventFormat;
  visibility?: EventVisibility | 'ALL';
  from?: string;
  to?: string;
  upcoming?: boolean;
  available?: boolean;
  community?: string;
  sort?: EventSort;
  page?: number;
}

export interface CreateEventInput {
  title: string;
  description: string;
  category: string;
  format: EventFormat;
  visibility: EventVisibility;
  communityId?: string | null;
  startAt: string;
  endAt: string;
  timezone: string;
  country?: string | null;
  city?: string | null;
  venueName?: string | null;
  venueLocation?: string | null;
  onlinePlatform?: string | null;
  onlineMeetingUrl?: string | null;
  joiningInstructions?: string | null;
  maximumCapacity?: number | null;
  registrationDeadline?: string | null;
  registrationRequiresApproval?: boolean;
  waitlistEnabled?: boolean;
}

export type UpdateEventInput = Partial<CreateEventInput>;
export interface EventImageInput { kind: 'poster' | 'cover'; path: string }

export const EVENT_PAGE_SIZE = 12;
export const ATTENDEE_PAGE_SIZE = 20;
export const EVENT_IMAGE_RULES = {
  poster: { bucket: 'event-posters', maxBytes: 4 * 1024 * 1024 },
  cover: { bucket: 'event-covers', maxBytes: 8 * 1024 * 1024 },
} as const;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
};
