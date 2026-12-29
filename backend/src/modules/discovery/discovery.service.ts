import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { signPaths } from '../../utils/supabaseErrors.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './discovery.repository.js';
import type {
  CityFilterValue,
  ConnectionStateView,
  DiscoverySections,
  FilterValue,
  Interest,
  Paginated,
  PersonProfile,
  PersonRow,
  PersonSummary,
} from './discovery.types.js';
import { peopleQuerySchema, type PeopleQuery } from './discovery.validation.js';

const PROFILE_AVATAR_BUCKET = 'profile-avatars';
const COMMUNITY_AVATAR_BUCKET = 'community-avatars';

const NOT_CONNECTED: ConnectionStateView = {
  status: 'NOT_CONNECTED',
  requestId: null,
  direction: null,
};

function intersect(current: string[] | undefined, next: string[]): string[] {
  if (current === undefined) return [...new Set(next)];
  const allowed = new Set(next);
  return current.filter((id) => allowed.has(id));
}

function toSummary(
  row: PersonRow,
  interests: Interest[],
  avatarUrl: string | null,
  isVerified: boolean,
  connection: ConnectionStateView,
): PersonSummary {
  const showProfessional = row.show_professional_info !== false;
  const showCountry = row.show_country !== false;
  const showCity = row.show_city !== false;
  return {
    userId: row.user_id,
    fullName: row.full_name,
    username: row.username,
    countryOfResidence: showCountry ? row.country_of_residence : null,
    cityOfResidence: showCity ? row.city_of_residence : null,
    occupation: showProfessional ? row.occupation : null,
    bio: row.bio,
    languages: showProfessional ? (row.languages ?? []) : [],
    skills: showProfessional ? (row.skills ?? []) : [],
    avatarUrl,
    interests: row.show_interests === false ? [] : interests,
    isVerified,
    allowConnectionRequests: row.allow_connection_requests !== false,
    allowDirectMessages: row.allow_direct_messages !== false,
    connection,
  };
}

async function buildSummaries(
  client: SupabaseClient,
  viewerId: string,
  rows: PersonRow[],
): Promise<PersonSummary[]> {
  const userIds = rows.map((row) => row.user_id);
  if (rows.length === 0) return [];

  const interestUserIds = rows
    .filter((row) => row.show_interests !== false)
    .map((row) => row.user_id);

  const [interests, avatars, verifiedIds, connectionStates] = await Promise.all([
    repository.readInterestsForUsers(client, interestUserIds),
    signPaths(
      client,
      PROFILE_AVATAR_BUCKET,
      rows.map((row) => row.avatar_path),
    ),
    repository.verifiedMemberIds(client),
    repository.readConnectionStates(client, viewerId, userIds),
  ]);

  const verified = new Set(verifiedIds);
  return rows.map((row) =>
    toSummary(
      row,
      interests.get(row.user_id) ?? [],
      row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
      verified.has(row.user_id),
      connectionStates.get(row.user_id) ?? NOT_CONNECTED,
    ),
  );
}

interface SearchContext {
  viewer: AuthenticatedUser;
  client: SupabaseClient;
  trackActivity: boolean;
  presetCandidates?: string[];
  presetExcluded?: string[];
}

async function runSearch(
  context: SearchContext,
  query: PeopleQuery,
): Promise<Paginated<PersonSummary>> {
  const { client, viewer } = context;
  if (context.trackActivity) await repository.touchActivity(client);

  let candidates: string[] | undefined;
  let excluded: string[] = [...(context.presetExcluded ?? [])];
  let effectiveCountry = query.country;
  let effectiveCity = query.city;

  if (context.presetCandidates) {
    candidates = intersect(candidates, context.presetCandidates);
  }

  if (query.q) {
    candidates = intersect(candidates, await repository.discoveryProfileIds(client, query.q));
  }

  if (query.interests && query.interests.length > 0) {
    const interestIds = await repository.resolveInterestIds(client, query.interests);
    candidates = intersect(
      candidates,
      await repository.matchingUserIds(client, interestIds, query.match),
    );
  }

  if (query.languages && query.languages.length > 0) {
    candidates = intersect(
      candidates,
      await repository.discoveryProfileIdsByLanguages(client, query.languages),
    );
  }

  if (query.community) {
    candidates = intersect(
      candidates,
      await repository.communityMemberUserIds(client, query.community),
    );
  }

  if (query.verified === 'true') {
    candidates = intersect(candidates, await repository.verifiedMemberIds(client));
  } else if (query.verified === 'false') {
    excluded = [...excluded, ...(await repository.verifiedMemberIds(client))];
  }

  if (query.nearMe === 'true') {
    const own = await repository.readOwnDiscoveryProfile(client, viewer.id);
    if (!own?.country_of_residence) {
      candidates = [];
    } else {
      effectiveCountry = own.country_of_residence;
      if (own.city_of_residence) effectiveCity = own.city_of_residence;
    }
  }

  if (candidates !== undefined && candidates.length === 0) {
    return { items: [], pagination: emptyPage(query.page, query.limit) };
  }

  const page = await repository.searchPeople(client, {
    term: undefined,
    candidateUserIds: candidates,
    excludeUserIds: excluded,
    country: effectiveCountry,
    city: effectiveCity,
    profession: query.profession,
    nearMe: query.nearMe === 'true',
    sort: query.sort,
    page: query.page,
    limit: query.limit,
    excludeUserId: viewer.id,
  });

  const items = await buildSummaries(client, viewer.id, page.rows);
  const totalPages = page.total === 0 ? 0 : Math.ceil(page.total / query.limit);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total: page.total,
      totalPages,
    },
  };
}

function emptyPage(page: number, limit: number) {
  return { page, limit, total: 0, totalPages: 0 };
}

export async function searchMembers(
  viewer: AuthenticatedUser,
  query: PeopleQuery,
): Promise<Paginated<PersonSummary>> {
  const client = createUserClient(viewer.accessToken);
  return runSearch({ viewer, client, trackActivity: true }, query);
}

export async function getMemberProfile(
  viewer: AuthenticatedUser,
  userId: string,
): Promise<PersonProfile> {
  const client = createUserClient(viewer.accessToken);

  const row = await repository.findPersonRow(client, userId, viewer.id);
  // RLS hides a private profile from other members, so it looks missing. That
  // is intended: the response must not reveal that the account exists.
  if (!row) throw AppError.notFound('That member was not found');

  const [summaries, communities] = await Promise.all([
    buildSummaries(client, viewer.id, [row]),
    repository.listPublicCommunitiesOf(client, userId),
  ]);

  const summary = summaries[0];
  if (!summary) throw AppError.notFound('That member was not found');

  const communityAvatars = await signPaths(
    client,
    COMMUNITY_AVATAR_BUCKET,
    communities.map((community) => community.avatar_path),
  );

  return {
    ...summary,
    profileVisibility: row.profile_visibility,
    joinedAt: row.created_at,
    communities: communities.map((community) => ({
      id: community.id,
      name: community.name,
      slug: community.slug,
      memberCount: community.member_count,
      avatarUrl: community.avatar_path
        ? (communityAvatars.get(community.avatar_path) ?? null)
        : null,
    })),
  };
}

const SECTION_QUERY: PeopleQuery = peopleQuerySchema.parse({ limit: '6' });

export async function listDiscoverySections(
  viewer: AuthenticatedUser,
): Promise<DiscoverySections> {
  const client = createUserClient(viewer.accessToken);
  await repository.touchActivity(client);
  const context: SearchContext = { viewer, client, trackActivity: false };

  const own = await repository.readOwnDiscoveryProfile(client, viewer.id);
  const ownInterestIds = await repository.readOwnInterestIds(client, viewer.id);
  const similarCandidates =
    ownInterestIds.length > 0
      ? await repository.matchingUserIds(client, ownInterestIds, 'any')
      : [];
  const sharedCandidates = (await repository.sharedCommunityMembers(client)).map(
    (row) => row.user_id,
  );
  const verifiedIds = await repository.verifiedMemberIds(client);

  const [recentlyJoined, verified, recentlyActive, similarInterests, sharedCommunities, nearMe] =
    await Promise.all([
      runSearch(context, SECTION_QUERY),
      verifiedIds.length > 0
        ? runSearch(context, { ...SECTION_QUERY, verified: 'true' })
        : Promise.resolve({ items: [] }),
      runSearch(context, { ...SECTION_QUERY, sort: 'active' }),
      similarCandidates.length > 0
        ? runSearch(
            { ...context, presetCandidates: similarCandidates },
            SECTION_QUERY,
          )
        : Promise.resolve({ items: [] }),
      sharedCandidates.length > 0
        ? runSearch(
            { ...context, presetCandidates: sharedCandidates },
            SECTION_QUERY,
          )
        : Promise.resolve({ items: [] }),
      own?.country_of_residence
        ? runSearch(context, { ...SECTION_QUERY, nearMe: 'true' })
        : Promise.resolve({ items: [] }),
    ]);

  return {
    recentlyJoined: recentlyJoined.items,
    verified: verified.items,
    recentlyActive: recentlyActive.items,
    similarInterests: similarInterests.items,
    sharedCommunities: sharedCommunities.items,
    nearMe: nearMe.items,
    nearMeAvailable: Boolean(own?.country_of_residence),
  };
}

export async function listCountries(viewer: AuthenticatedUser): Promise<FilterValue[]> {
  return repository.listCountries(createUserClient(viewer.accessToken));
}

export async function listCities(
  viewer: AuthenticatedUser,
  country?: string,
): Promise<CityFilterValue[]> {
  return repository.listCities(createUserClient(viewer.accessToken), country);
}

export async function listLanguages(viewer: AuthenticatedUser): Promise<string[]> {
  return repository.listLanguages(createUserClient(viewer.accessToken));
}

export async function listInterests(
  viewer: AuthenticatedUser,
  term?: string,
): Promise<Interest[]> {
  return repository.listInterestCatalogue(createUserClient(viewer.accessToken), term);
}
