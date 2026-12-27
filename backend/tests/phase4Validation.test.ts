import { describe, expect, it } from 'vitest';
import {
  cleanSearchTerm,
  peopleQuerySchema,
} from '../src/modules/discovery/discovery.validation.js';
import {
  communityImageSchema,
  communityQuerySchema,
  createCommunitySchema,
  memberRoleSchema,
  reviewMembershipSchema,
  updateCommunitySchema,
} from '../src/modules/communities/community.validation.js';
import { mapPhaseError } from '../src/utils/supabaseErrors.js';

const CATEGORY = 'social-cultural';

describe('search term sanitisation', () => {
  it('removes characters that have a meaning in the filter syntax', () => {
    expect(cleanSearchTerm('  wanjiru, (kamau)%  ')).toBe('wanjiru kamau');
  });

  it('turns a term that is only special characters into an empty string', () => {
    expect(cleanSearchTerm(',,()%"')).toBe('');
  });

  it('keeps a normal name and a connected surname unchanged', () => {
    expect(cleanSearchTerm('Wanjiru Kamau-Otieno')).toBe('Wanjiru Kamau-Otieno');
  });
});

describe('people query schema', () => {
  it('applies the page and limit defaults', () => {
    const parsed = peopleQuerySchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.limit).toBe(12);
    expect(parsed.sort).toBe('recent');
    expect(parsed.match).toBe('any');
  });

  it('drops an empty search term instead of sending it to the database', () => {
    expect(peopleQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
    expect(peopleQuerySchema.parse({ q: '(,%)' }).q).toBeUndefined();
  });

  it('limits interest slugs to eight unique values', () => {
    const slugs = ['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7', 'h8', 'i9'];
    const parsed = peopleQuerySchema.parse({ interests: [...slugs, 'a1'].join(',') });
    expect(parsed.interests).toHaveLength(8);
  });

  it('rejects a page below one and a limit above the maximum', () => {
    expect(peopleQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(peopleQuerySchema.safeParse({ limit: '25' }).success).toBe(false);
  });

  it('rejects an unsupported sort order', () => {
    expect(peopleQuerySchema.safeParse({ sort: 'relevance' }).success).toBe(false);
  });
});

const validCommunity = {
  name: 'Kenyans in Germany',
  description: 'A community for Kenyans who live and work in Germany.',
  country: 'Germany',
  city: 'Berlin',
  category: CATEGORY,
  visibility: 'PUBLIC',
  joinPolicy: 'APPROVAL',
};

describe('create community schema', () => {
  it('accepts a complete community', () => {
    expect(createCommunitySchema.safeParse(validCommunity).success).toBe(true);
  });

  it('rejects a name that is too short', () => {
    expect(createCommunitySchema.safeParse({ ...validCommunity, name: 'KE' }).success).toBe(false);
  });

  it('rejects a description that is too short', () => {
    expect(
      createCommunitySchema.safeParse({ ...validCommunity, description: 'Too short' }).success,
    ).toBe(false);
  });

  it('rejects an invalid category format', () => {
    expect(
      createCommunitySchema.safeParse({ ...validCommunity, category: 'Social & Cultural' }).success,
    ).toBe(false);
  });

  it('rejects an unsupported visibility', () => {
    expect(
      createCommunitySchema.safeParse({ ...validCommunity, visibility: 'HIDDEN' }).success,
    ).toBe(false);
  });

  it('rejects unknown fields, so created_by cannot be supplied', () => {
    expect(
      createCommunitySchema.safeParse({
        ...validCommunity,
        created_by: '00000000-0000-4000-8000-000000000001',
      }).success,
    ).toBe(false);
    expect(
      createCommunitySchema.safeParse({
        ...validCommunity,
        member_count: 500,
      }).success,
    ).toBe(false);
  });
});

describe('update community schema', () => {
  it('accepts a single field', () => {
    expect(updateCommunitySchema.safeParse({ city: 'Munich' }).success).toBe(true);
  });

  it('rejects an empty update', () => {
    expect(updateCommunitySchema.safeParse({}).success).toBe(false);
  });

  it('rejects an attempt to change the member count', () => {
    expect(updateCommunitySchema.safeParse({ member_count: 900 }).success).toBe(false);
  });
});

describe('community query schema', () => {
  it('lists only public communities by default', () => {
    const parsed = communityQuerySchema.parse({});
    expect(parsed.visibility).toBe('PUBLIC');
    expect(parsed.sort).toBe('recent');
    expect(parsed.limit).toBe(12);
  });

  it('accepts the ALL visibility for the owner view', () => {
    expect(communityQuerySchema.parse({ visibility: 'ALL' }).visibility).toBe('ALL');
  });

  it('rejects an unsupported sort order', () => {
    expect(communityQuerySchema.safeParse({ sort: 'trending' }).success).toBe(false);
  });
});

describe('membership decision and role schemas', () => {
  it('accepts approve and reject', () => {
    expect(reviewMembershipSchema.safeParse({ decision: 'APPROVED' }).success).toBe(true);
    expect(reviewMembershipSchema.safeParse({ decision: 'REJECTED' }).success).toBe(true);
  });

  it('rejects a short decision word', () => {
    expect(reviewMembershipSchema.safeParse({ decision: 'APPROVE' }).success).toBe(false);
  });

  it('does not let a role change grant OWNER', () => {
    expect(memberRoleSchema.safeParse({ role: 'OWNER' }).success).toBe(false);
    expect(memberRoleSchema.safeParse({ role: 'ORGANISER' }).success).toBe(true);
  });
});

describe('community image schema', () => {
  it('accepts an avatar path with an image kind', () => {
    expect(communityImageSchema.safeParse({ kind: 'avatar', path: 'abc/1.png' }).success).toBe(true);
  });

  it('rejects an unknown image kind', () => {
    expect(communityImageSchema.safeParse({ kind: 'logo', path: 'abc/1.png' }).success).toBe(false);
  });
});

describe('phase 4 error mapping', () => {
  const fallback = new Error('fallback') as never;

  it('maps a raised function message to a safe response', () => {
    const mapped = mapPhaseError({ message: 'ALREADY_MEMBER' }, 'not ready', fallback);
    expect(mapped.statusCode).toBe(409);
    expect(mapped.code).toBe('ALREADY_MEMBER');
  });

  it('maps a prefixed function message', () => {
    const mapped = mapPhaseError({ message: 'P0001: OWNER_MUST_TRANSFER' }, 'not ready', fallback);
    expect(mapped.code).toBe('OWNER_MUST_TRANSFER');
  });

  it('maps a duplicate community name', () => {
    const mapped = mapPhaseError(
      { code: '23505', message: 'duplicate key value violates unique constraint "communities_name_unique"' },
      'not ready',
      fallback,
    );
    expect(mapped.statusCode).toBe(409);
    expect(mapped.code).toBe('COMMUNITY_NAME_TAKEN');
  });

  it('reports a missing table as not ready, never as a server crash', () => {
    const mapped = mapPhaseError({ code: '42P01', message: 'relation does not exist' }, 'not ready', fallback);
    expect(mapped.statusCode).toBe(503);
    expect(mapped.code).toBe('DATABASE_NOT_READY');
  });

  it('does not echo an unlisted function message', () => {
    const mapped = mapPhaseError(
      { code: 'P0001', message: 'internal detail about a table' },
      'not ready',
      fallback,
    );
    expect(mapped).toBe(fallback);
  });
});
