# People discovery

## What it does

`/discover` lets a signed-in member find other members by name, username, country, city,
occupation, biography keywords and shared interests. Results come from the real `profiles` table.
There is no sample data and no client-side filtering of a downloaded table.

## Request flow

1. The page reads its filters from the address, for example
   `/discover?country=Germany&city=Berlin&interests=technology,career&sort=name&page=2`.
2. `discoveryService.searchPeople()` calls `GET /api/discovery/people` with the access token.
3. The API verifies the token (`authenticate`), validates the query with Zod, resolves interest
   slugs to ids, finds members with those interests, then runs one paginated profile query.
4. The API signs the avatar paths in one storage request and returns cards:
   `{ userId, fullName, username, countryOfResidence, cityOfResidence, occupation, bio,
   avatarUrl, interests[] }`.
5. The page renders the cards, the result count, the active filters and the pager.

## Response shape

```json
{
  "success": true,
  "message": "People retrieved successfully",
  "data": {
    "items": [],
    "pagination": { "page": 1, "limit": 12, "total": 0, "totalPages": 0 }
  }
}
```

## Rules

- Only a valid access token can read discovery results.
- The viewer is not shown in their own results.
- A profile appears only when `discoverable = true` and `profile_visibility` is `PUBLIC` or
  `MEMBERS`. `PRIVATE` profiles never appear.
- Email addresses are never returned. The API does not select the email column at all.
- The page size is 12. The maximum is 24.
- Empty results, a failed request and a slow request each have their own state in the page.

## Public profile page

`/people/:id` shows one member: display name, username, avatar, country, city, occupation,
biography, interests, join month and public community memberships.

- A private profile returns "That member was not found". The API does not say whether the account
  exists.
- The community list comes from `public.list_public_community_memberships()`, which returns public
  communities only.
- No email, phone number, exact address or moderation field is ever returned.

## Page files

| File | Role |
| --- | --- |
| `features/discovery/pages/DiscoverPeople.tsx` | Page, URL filters, paging, states |
| `features/discovery/pages/PublicProfile.tsx` | Public profile view |
| `features/discovery/components/PeopleCard.tsx` | One member card |
| `features/discovery/components/PeopleGrid.tsx` | Grid of cards |
| `features/discovery/components/PeopleFilters.tsx` | Filter sidebar |
| `features/discovery/components/PeopleSearch.tsx` | Search form |
| `features/discovery/components/DiscoveryEmptyState.tsx` | Empty result message |
| `features/discovery/services/discoveryService.ts` | API calls |
| `backend/src/modules/discovery/*` | Routes, controller, service, repository, validation |
