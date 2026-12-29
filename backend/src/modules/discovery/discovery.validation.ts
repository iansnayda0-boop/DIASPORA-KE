import { z } from 'zod';

/**
 * Discovery input rules.
 *
 * Search text is cleaned before it reaches PostgREST. Characters that have a
 * meaning in the filter syntax (comma, parentheses, quotes, percent, star) are
 * replaced by a space. That keeps a search value a value: it cannot break the
 * filter order or inject another column comparison.
 */
export const SEARCH_MAX_LENGTH = 80;

export function cleanSearchTerm(value: string): string {
  return value
    .replace(/[%,()*:"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const searchTerm = z
  .string()
  .trim()
  .max(SEARCH_MAX_LENGTH, 'Keep the search under 80 characters')
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    const cleaned = cleanSearchTerm(value);
    return cleaned.length === 0 ? undefined : cleaned;
  });

const countryFilter = z.string().trim().min(2).max(60).optional();
const cityFilter = z.string().trim().min(2).max(80).optional();
const professionFilter = z
  .string()
  .trim()
  .max(80)
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    const cleaned = cleanSearchTerm(value);
    return cleaned.length === 0 ? undefined : cleaned;
  });

const csvValues = (max: number) =>
  z
    .string()
    .trim()
    .max(400)
    .optional()
    .transform((value) => {
      if (!value) return undefined;
      const items = value
        .split(',')
        .map((item) => cleanSearchTerm(item).toLowerCase())
        .filter((item) => item.length > 0);
      if (items.length === 0) return undefined;
      return [...new Set(items)].slice(0, max);
    });

export const peopleQuerySchema = z.object({
  q: searchTerm,
  country: countryFilter,
  city: cityFilter,
  profession: professionFilter,
  /** Comma-separated interest slugs, for example "technology,networking". */
  interests: csvValues(8),
  /** Comma-separated language names, for example "English,Swahili". */
  languages: csvValues(5),
  verified: z.enum(['true', 'false']).optional(),
  community: z.uuid('The community id is not valid').optional(),
  nearMe: z.enum(['true', 'false']).optional(),
  match: z.enum(['any', 'all']).default('any'),
  sort: z.enum(['recent', 'name', 'active']).default('recent'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export type PeopleQuery = z.infer<typeof peopleQuerySchema>;
export type PeopleQueryInput = z.input<typeof peopleQuerySchema>;

export const citiesQuerySchema = z.object({
  country: z.string().trim().min(2).max(60).optional(),
});

export type CitiesQuery = z.infer<typeof citiesQuerySchema>;

export const personIdSchema = z.object({
  id: z.uuid('The member id is not valid'),
});

export const interestsQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
});
