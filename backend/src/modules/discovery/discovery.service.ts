import { createUserClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { signPaths } from '../../utils/supabaseErrors.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './discovery.repository.js';
import type {
  CityFilterValue,
  FilterValue,
  Interest,
  Paginated,
  PersonProfile,
  PersonRow,
  PersonSummary,
} from './discovery.types.js';
import type { PeopleQuery } from './discovery.validation.js';

const PROFILE_AVATAR_BUCKET = 'profile-avatars';
const COMMUNITY_AVATAR_BUCKET = 'community-avatars';

function toSummary(row: PersonRow, interests: Interest[], avatarUrl: string | null): PersonSummary {
  return {
    userId: row.user_id,
    fullName: row.full_name,
    username: row.username,
    countryOfResidence: row.country_of_residence,
    cityOfResidence: row.city_of_residence,
    occupation: row.occupation,
    bio: row.bio,
    avatarUrl,
    interests,
  };
}

export async function searchMembers(
  viewer: AuthenticatedUser,
  query: PeopleQuery,
): Promise<Paginated<PersonSummary>> {
  const client = createUserClient(viewer.accessToken);

  const interestIds = query.interests
    ? await repository.resolveInterestIds(client, query.interests)
    : undefined;

  const candidateUserIds = interestIds
    ? await repository.matchingUserIds(client, interestIds, query.match)
    : undefined;

  const page = await repository.searchPeople(
    client,
    {
      term: query.q,
      country: query.country,
      city: query.city,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
      excludeUserId: viewer.id,
    },
    candidateUserIds,
  );

  const userIds = page.rows.map((row) => row.user_id);
  const [interests, avatars] = await Promise.all([
    repository.readInterestsForUsers(client, userIds),
    signPaths(
      client,
      PROFILE_AVATAR_BUCKET,
      page.rows.map((row) => row.avatar_path),
    ),
  ]);

  const items = page.rows.map((row) =>
    toSummary(
      row,
      interests.get(row.user_id) ?? [],
      row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
    ),
  );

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

export async function getMemberProfile(
  viewer: AuthenticatedUser,
  userId: string,
): Promise<PersonProfile> {
  const client = createUserClient(viewer.accessToken);

  const row = await repository.findPersonRow(client, userId, viewer.id);
  // RLS hides a private profile from other members, so it looks missing. That
  // is intended: the response must not reveal that the account exists.
  if (!row) throw AppError.notFound('That member was not found');

  const [interests, communities] = await Promise.all([
    repository.readInterestsForUsers(client, [userId]),
    repository.listPublicCommunitiesOf(client, userId),
  ]);

  const [avatars, communityAvatars] = await Promise.all([
    signPaths(client, PROFILE_AVATAR_BUCKET, [row.avatar_path]),
    signPaths(
      client,
      COMMUNITY_AVATAR_BUCKET,
      communities.map((community) => community.avatar_path),
    ),
  ]);

  return {
    ...toSummary(
      row,
      interests.get(userId) ?? [],
      row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
    ),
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

export async function listCountries(viewer: AuthenticatedUser): Promise<FilterValue[]> {
  return repository.listCountries(createUserClient(viewer.accessToken));
}

export async function listCities(
  viewer: AuthenticatedUser,
  country?: string,
): Promise<CityFilterValue[]> {
  return repository.listCities(createUserClient(viewer.accessToken), country);
}

export async function listInterests(
  viewer: AuthenticatedUser,
  term?: string,
): Promise<Interest[]> {
  return repository.listInterestCatalogue(createUserClient(viewer.accessToken), term);
}
