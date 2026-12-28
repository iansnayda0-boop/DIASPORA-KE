import { z } from 'zod';
import {
  COMMUNITY_JOIN_POLICIES,
  COMMUNITY_SORTS,
  COMMUNITY_VISIBILITIES,
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUSES,
} from './community.types.js';
import { cleanSearchTerm } from '../discovery/discovery.validation.js';

const name = z
  .string()
  .trim()
  .min(3, 'Use at least 3 characters for the name')
  .max(80, 'Keep the name under 80 characters');

const description = z
  .string()
  .trim()
  .min(10, 'Write at least 10 characters about the community')
  .max(2000, 'Keep the description under 2000 characters');

const category = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{2,40}$/, 'Choose a category from the list');

const optionalCountry = z.string().trim().min(2, 'Choose a country').max(60).optional();
const optionalCountryCode = z.string().trim().regex(/^[A-Z]{2}$/, 'Choose a valid country code').optional();
const optionalCity = z.string().trim().min(2, 'Enter a city').max(80).optional();

export const createCommunitySchema = z
  .object({
    name,
    description,
    country: optionalCountry,
    countryCode: optionalCountryCode,
    city: optionalCity,
    isGlobal: z.boolean().optional().default(false),
    category,
    visibility: z.enum(COMMUNITY_VISIBILITIES, 'Choose public or private'),
    joinPolicy: z.enum(COMMUNITY_JOIN_POLICIES, 'Choose open, approval or invite only'),
    subcategoryIds: z.array(z.uuid()).max(20).optional().default([]),
    audienceIds: z.array(z.uuid()).max(20).optional().default([]),
    tags: z.array(z.string().trim().min(2).max(30)).max(10).optional().default([]),
    audienceDescription: z.string().trim().max(500).optional(),
    guidelines: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine(
    (value) => value.isGlobal || Boolean(value.country),
    { message: 'Choose a country for a location-specific community', path: ['country'] },
  )
  .refine(
    (value) => !value.isGlobal || (!value.country && !value.city && !value.countryCode),
    { message: 'A global community cannot have a country or city', path: ['isGlobal'] },
  )
  .refine(
    (value) => !value.city || Boolean(value.country),
    { message: 'Choose a country for the city', path: ['city'] },
  );

export type CreateCommunityInput = z.infer<typeof createCommunitySchema>;

export const updateCommunitySchema = z
  .object({
    name: name.optional(),
    description: description.optional(),
    country: optionalCountry,
    countryCode: optionalCountryCode,
    city: optionalCity,
    isGlobal: z.boolean().optional(),
    category: category.optional(),
    visibility: z.enum(COMMUNITY_VISIBILITIES).optional(),
    joinPolicy: z.enum(COMMUNITY_JOIN_POLICIES).optional(),
    subcategoryIds: z.array(z.uuid()).max(20).optional(),
    audienceIds: z.array(z.uuid()).max(20).optional(),
    tags: z.array(z.string().trim().min(2).max(30)).max(10).optional(),
    audienceDescription: z.string().trim().max(500).optional(),
    guidelines: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'There is nothing to update');

export type UpdateCommunityInput = z.infer<typeof updateCommunitySchema>;

export const inviteCommunityMemberSchema = z
  .object({
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),
  })
  .strict();

export const communityIdSchema = z.object({
  id: z.uuid('The community id is not valid'),
});

export const communityMemberParamsSchema = z.object({
  id: z.uuid('The community id is not valid'),
  membershipId: z.uuid('The membership id is not valid'),
});

export const communityQuerySchema = z.object({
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
  countryCode: z.string().trim().regex(/^[A-Z]{2}$/).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  category: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{2,40}$/)
    .optional(),
  subcategory: z.uuid().optional(),
  audience: z.uuid().optional(),
  tag: z.string().trim().min(2).max(30).optional(),
  global: z.enum(['true', 'false']).optional().transform((value) => value === undefined ? undefined : value === 'true'),
  visibility: z.enum([...COMMUNITY_VISIBILITIES, 'ALL']).default('PUBLIC'),
  joinPolicy: z.enum(COMMUNITY_JOIN_POLICIES).optional(),
  sort: z.enum(COMMUNITY_SORTS).default('recent'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export type CommunityQuery = z.infer<typeof communityQuerySchema>;

export const membersQuerySchema = z.object({
  status: z.enum(MEMBERSHIP_STATUSES).default('APPROVED'),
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
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type MembersQuery = z.infer<typeof membersQuerySchema>;

export const reviewMembershipSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED'], 'Choose approve or reject'),
  })
  .strict();

export type ReviewMembershipInput = z.infer<typeof reviewMembershipSchema>;

export const memberRoleSchema = z
  .object({
    role: z.enum(['ORGANISER', 'MEMBER'], 'Choose organiser or member'),
  })
  .strict();

export type MemberRoleInput = z.infer<typeof memberRoleSchema>;

export const transferOwnershipSchema = z
  .object({
    userId: z.uuid('Choose a valid member'),
  })
  .strict();

export type TransferOwnershipInput = z.infer<typeof transferOwnershipSchema>;

export const communityImageSchema = z
  .object({
    kind: z.enum(['avatar', 'cover'], 'Choose an image type'),
    path: z.string().trim().min(3, 'The image path is missing').max(300),
  })
  .strict();

export type CommunityImageInput = z.infer<typeof communityImageSchema>;

export const communityImageQuerySchema = z.object({
  kind: z.enum(['avatar', 'cover'], 'Choose an image type'),
});

export const communityCitiesQuerySchema = z.object({
  country: z.string().trim().min(2).max(60).optional(),
});

export const communityRoleEnum = z.enum(MEMBERSHIP_ROLES);
