import { z } from 'zod';
import { EVENT_FORMATS, EVENT_SORTS, EVENT_VISIBILITIES } from './event.types.js';
import { cleanSearchTerm } from '../discovery/discovery.validation.js';

/**
 * Dates arrive as an ISO 8601 instant with a time part, for example
 * "2026-08-14T18:00:00.000Z". They are stored as TIMESTAMPTZ, never as text.
 */
const instant = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'Enter a date and time')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid date and time')
  .transform((value) => new Date(value).toISOString());

const optionalInstant = z
  .union([z.literal(''), z.null(), z.string()])
  .optional()
  .transform((value) => (value === '' || value === null ? null : value))
  .pipe(instant.nullable().optional());

const timezone = z
  .string()
  .trim()
  .min(3, 'Choose a timezone')
  .max(60)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Choose a valid timezone, for example Africa/Nairobi');

const text = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max);

const optionalText = (max: number) =>
  z
    .union([z.literal(''), z.null(), z.string().max(max)])
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (value === null) return null;
      const trimmed = value.trim();
      return trimmed.length === 0 ? null : trimmed;
    });

const httpUrl = z
  .string()
  .trim()
  .min(8, 'Enter the meeting link')
  .max(500)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Enter a full link that starts with https://');

/** The fields that decide whether an event row is complete and consistent. */
export interface EventShapeInput {
  format: (typeof EVENT_FORMATS)[number];
  visibility: (typeof EVENT_VISIBILITIES)[number];
  communityId?: string | null;
  startAt: string;
  endAt: string;
  registrationDeadline?: string | null;
  venueName?: string | null;
  venueLocation?: string | null;
  country?: string | null;
  city?: string | null;
  onlineMeetingUrl?: string | null;
}

export interface ShapeProblem {
  field: string;
  message: string;
}

/**
 * Cross-field rules, shared by create and update. An update is checked after it
 * is merged with the stored row, so a partial edit can never produce a physical
 * event without a venue or an end time before the start time.
 */
export function eventShapeProblems(input: EventShapeInput): ShapeProblem[] {
  const problems: ShapeProblem[] = [];

  if (Date.parse(input.endAt) <= Date.parse(input.startAt)) {
    problems.push({ field: 'endAt', message: 'The end time must be after the start time' });
  }

  if (
    input.registrationDeadline &&
    Date.parse(input.registrationDeadline) > Date.parse(input.startAt)
  ) {
    problems.push({
      field: 'registrationDeadline',
      message: 'Registration must close before the event starts',
    });
  }

  if (input.visibility === 'COMMUNITY' && !input.communityId) {
    problems.push({ field: 'communityId', message: 'Choose the community for this event' });
  }

  if (input.format !== 'ONLINE') {
    if (!input.venueName) {
      problems.push({ field: 'venueName', message: 'Enter the venue name' });
    }
    if (!input.venueLocation) {
      problems.push({ field: 'venueLocation', message: 'Enter the venue address' });
    }
    if (!input.country) problems.push({ field: 'country', message: 'Choose the country' });
    if (!input.city) problems.push({ field: 'city', message: 'Enter the city' });
  }

  if (input.format !== 'PHYSICAL' && !input.onlineMeetingUrl) {
    problems.push({ field: 'onlineMeetingUrl', message: 'Enter the meeting link' });
  }

  return problems;
}

const baseFields = {
  title: text(3, 120, 'Use at least 3 characters for the title'),
  description: text(20, 4000, 'Write at least 20 characters about the event'),
  category: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{2,40}$/, 'Choose a category from the list'),
  format: z.enum(EVENT_FORMATS, 'Choose physical, online or hybrid'),
  visibility: z.enum(EVENT_VISIBILITIES, 'Choose who may see this event'),
  communityId: z
    .union([z.literal(''), z.null(), z.uuid('Choose a valid community')])
    .optional()
    .transform((value) => (value === '' || value === null ? null : value)),
  startAt: instant,
  endAt: instant,
  timezone: timezone,
  country: optionalText(60),
  city: optionalText(80),
  venueName: optionalText(120),
  venueLocation: optionalText(200),
  onlinePlatform: optionalText(40),
  onlineMeetingUrl: z
    .union([z.literal(''), z.null(), httpUrl])
    .optional()
    .transform((value) => (value === '' || value === null ? null : value)),
  joiningInstructions: optionalText(1000),
  maximumCapacity: z
    .union([z.literal(''), z.null(), z.coerce.number().int().min(1).max(100000)])
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (value === '' || value === null) return null;
      return value;
    }),
  registrationDeadline: optionalInstant,
  registrationRequiresApproval: z.boolean().optional(),
  waitlistEnabled: z.boolean().optional(),
};

export const createEventSchema = z
  .object(baseFields)
  .strict()
  .superRefine((value, context) => {
    for (const problem of eventShapeProblems(value)) {
      context.addIssue({ code: 'custom', path: [problem.field], message: problem.message });
    }
  });

export type CreateEventInput = z.infer<typeof createEventSchema>;

export const updateEventSchema = z
  .object({
    ...baseFields,
    title: baseFields.title.optional(),
    description: baseFields.description.optional(),
    category: baseFields.category.optional(),
    format: baseFields.format.optional(),
    visibility: baseFields.visibility.optional(),
    startAt: baseFields.startAt.optional(),
    endAt: baseFields.endAt.optional(),
    timezone: baseFields.timezone.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'There is nothing to update');

export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const eventIdSchema = z.object({
  id: z.uuid('The event id is not valid'),
});

export const eventQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      const cleaned = cleanSearchTerm(value);
      return cleaned.length === 0 ? undefined : cleaned;
    }),
  country: z.string().trim().min(2).max(60).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  category: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{2,40}$/)
    .optional(),
  format: z.enum(EVENT_FORMATS).optional(),
  visibility: z.enum([...EVENT_VISIBILITIES, 'ALL']).default('ALL'),
  from: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}/)
    .optional(),
  to: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}/)
    .optional(),
  upcoming: z.enum(['true', 'false']).default('true'),
  available: z.enum(['true', 'false']).default('false'),
  community: z.uuid('The community id is not valid').optional(),
  sort: z.enum(EVENT_SORTS).default('soonest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export type EventQuery = z.infer<typeof eventQuerySchema>;

export const attendeesQuerySchema = z.object({
  status: z
    .enum(['ALL', 'PENDING', 'CONFIRMED', 'WAITLISTED', 'CANCELLED', 'REJECTED'])
    .default('ALL'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type AttendeesQuery = z.infer<typeof attendeesQuerySchema>;

export const reviewRegistrationSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
  })
  .strict();

export type ReviewRegistrationInput = z.infer<typeof reviewRegistrationSchema>;

export const eventAnnouncementSchema = z
  .object({
    title: z.string().trim().min(3, 'Use at least 3 characters for the title').max(120),
    body: z.string().trim().min(3, 'Write at least 3 characters').max(2000),
  })
  .strict();

export type EventAnnouncementInput = z.infer<typeof eventAnnouncementSchema>;

export const eventRegistrationUserSchema = z.object({
  id: z.uuid('The event id is not valid'),
  userId: z.uuid('The member id is not valid'),
});

export const eventImageSchema = z
  .object({
    kind: z.enum(['poster', 'cover'], 'Choose an image type'),
    path: z.string().trim().min(3, 'The image path is missing').max(300),
  })
  .strict();

export type EventImageInput = z.infer<typeof eventImageSchema>;

export const eventImageQuerySchema = z.object({
  kind: z.enum(['poster', 'cover'], 'Choose an image type'),
});

export const eventCitiesQuerySchema = z.object({
  country: z.string().trim().min(2).max(60).optional(),
});
