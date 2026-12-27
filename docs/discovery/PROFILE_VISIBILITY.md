# Profile visibility in discovery

## The two settings that matter

| Column | Values | Meaning |
| --- | --- | --- |
| `profile_visibility` | `PUBLIC`, `MEMBERS`, `PRIVATE` | Who may read the profile row |
| `discoverable` | true, false | Whether the member appears in search results |

Both live in `public.profiles` and are set on `/settings` (Phase 3).

## What each combination does

| Visibility | Discoverable | Appears in discovery | Profile page by direct link |
| --- | --- | --- | --- |
| PUBLIC | yes | yes | yes, for any signed-in member |
| MEMBERS | yes | yes | yes, for any signed-in member |
| PUBLIC / MEMBERS | no | **no** | yes, for a signed-in member |
| PRIVATE | any | no | no, the owner only |

`MEMBERS` and `PUBLIC` behave the same here because Phase 4 discovery is limited to signed-in
members. The difference matters for anonymous visitors, who cannot reach discovery at all.

## How it is enforced

Three layers, in this order:

1. **Query filter.** `GET /api/discovery/people` always adds `discoverable = true` and
   `profile_visibility <> 'PRIVATE'`.
2. **RLS.** `profiles: read own`, `profiles: read public` and `profiles: read members only` decide
   which rows a token may read. A forgotten filter still cannot return a private row.
3. **Response mapping.** The API selects a fixed column list. Email, `user_roles` and other
   internal data are never selected, so they cannot leak through a wider select.

## Private profile by direct link

`GET /api/discovery/people/:id` reads through RLS. A private profile of another member returns no
row, and the API answers `404` with "That member was not found". It does not reveal that the
account exists. The frontend shows "Profile not available".

## Discoverability off

A member who turns discoverability off disappears from search and from the country and city counts,
but a member who knows the link can still open the profile if its visibility allows it. That is
intended: discoverability controls discovery, not access.

## Pictures

Avatars live in the private `profile-avatars` bucket. The API returns one-hour signed URLs. A
viewer who may not read the profile cannot obtain a signed URL for its picture.

## Blocking

Blocking relationships arrive in a later phase. `docs/database/PHASE_4_RLS_POLICIES.md` records
where the extra condition will go.
