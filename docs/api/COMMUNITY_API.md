# Community API

Base path: `/api/communities`. Every endpoint needs a token; write endpoints also need a confirmed
email (`403 EMAIL_NOT_VERIFIED`).

Envelope: `{ success, message, data }` or `{ success, message, code, details? }`.

## Summary

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Browse public communities |
| POST | `/` | Create a community |
| GET | `/me` | The caller's communities |
| GET | `/categories` | Category catalogue |
| GET | `/countries` | Country filter values |
| GET | `/cities?country=` | City filter values |
| GET | `/:id` | Details |
| PATCH | `/:id` | Update details |
| GET | `/:id/members?status=&q=&page=` | Member list |
| GET | `/:id/requests` | Pending requests (managers) |
| POST | `/:id/join` | Join or request |
| DELETE | `/:id/request` | Cancel the caller's request |
| POST | `/:id/leave` | Leave |
| PATCH | `/:id/requests/:membershipId` | Approve or reject |
| PATCH | `/:id/members/:membershipId/role` | Change a role |
| DELETE | `/:id/members/:membershipId` | Remove a member |
| POST | `/:id/transfer-ownership` | Transfer ownership |
| PUT | `/:id/image` | Store an uploaded image path |
| DELETE | `/:id/image?kind=` | Remove an image |

## GET /api/communities

| Query | Type | Default |
| --- | --- | --- |
| `q` | string (80) | – |
| `country`, `city`, `category` | string | – |
| `visibility` | `PUBLIC` \| `PRIVATE` \| `ALL` | `PUBLIC` |
| `joinPolicy` | `OPEN` \| `APPROVAL` | – |
| `sort` | `recent` \| `name` \| `popular` | `recent` |
| `page`, `limit` | int | 1, 12 |

The browse list never widens to a private community the caller is not in. `ALL` means "public ones
plus the caller's own communities", and `PRIVATE` means "the caller's own private communities only".
The SQL functions that supply filter counts return public rows only.

Community object:

```json
{
  "id": "uuid",
  "name": "Kenyans in Germany",
  "slug": "kenyans-in-germany",
  "description": "…",
  "country": "Germany",
  "city": "Berlin",
  "category": { "slug": "social-cultural", "name": "Social and Cultural" },
  "visibility": "PUBLIC",
  "joinPolicy": "APPROVAL",
  "avatarUrl": "https://…signed…",
  "coverUrl": null,
  "memberCount": 3,
  "createdAt": "2026-12-27T…",
  "updatedAt": "2026-12-27T…",
  "viewer": { "isMember": false, "role": null, "status": null, "canManage": false, "isOwner": false }
}
```

## POST /api/communities

Body: `name`, `description`, `country`, `city`, `category`, `visibility`, `joinPolicy`. Unknown
fields are rejected. `201` returns the new community with `viewer.role = "OWNER"`.

Errors: `400 VALIDATION_ERROR`, `409 COMMUNITY_NAME_TAKEN`, `403 EMAIL_NOT_VERIFIED`.

## GET /api/communities/:id

Returns the community fields plus:

- `organisers: [{ membershipId, userId, displayName, username, avatarUrl, role, … }]`
- `counts: { approved, pending }` for managers, `null` otherwise
- `memberListVisible: boolean`

## PATCH /api/communities/:id

Any subset of the create fields. `403 FORBIDDEN` unless the caller is the owner or an organiser.

## Membership actions

| Call | Body | Success message | Errors |
| --- | --- | --- | --- |
| `POST /:id/join` | – | "You joined the community." or "Your request was sent…" | `409 ALREADY_MEMBER`, `409 ALREADY_REQUESTED`, `404 COMMUNITY_NOT_FOUND` |
| `DELETE /:id/request` | – | "Your request was cancelled" | `404 NO_PENDING_REQUEST` |
| `POST /:id/leave` | – | "You left the community" | `409 OWNER_MUST_TRANSFER`, `400 NOT_A_MEMBER` |
| `PATCH /:id/requests/:membershipId` | `{ "decision": "APPROVED" }` | "Membership request approved" | `403 FORBIDDEN`, `403 CANNOT_REVIEW_OWN`, `409 ALREADY_REVIEWED` |
| `PATCH /:id/members/:membershipId/role` | `{ "role": "ORGANISER" }` | "Member role updated" | `403 FORBIDDEN`, `409 CANNOT_CHANGE_OWNER`, `400 USE_TRANSFER` |
| `DELETE /:id/members/:membershipId` | – | "Member removed" | `403 FORBIDDEN`, `409 CANNOT_REMOVE_OWNER` |
| `POST /:id/transfer-ownership` | `{ "userId": "uuid" }` | "Ownership transferred" | `403 FORBIDDEN`, `400 NEW_OWNER_NOT_A_MEMBER` |

Join, cancel, leave and transfer return the updated community, so the page needs no second request.

## Members

`GET /:id/members` returns
`{ items: [{ membershipId, userId, displayName, username, avatarUrl, country, city, occupation, role, status, joinedAt, requestedAt }], page, limit, hasMore }`.

`status` is `APPROVED` (default) or `PENDING`. Pending needs a manager; a private community's
approved list needs membership.

## Images

1. The browser uploads the file with its own token to `community-avatars` or `community-covers`.
2. `PUT /:id/image` with `{ kind: "avatar" | "cover", path: "<id>/<file>" }` stores the path.
3. `DELETE /:id/image?kind=avatar` clears it and deletes the object.

The path must start with the community id. A path from another community returns
`400 INVALID_IMAGE_PATH`.

## Error codes used by Phase 4

`VALIDATION_ERROR`, `MISSING_TOKEN`, `INVALID_TOKEN`, `EMAIL_NOT_VERIFIED`, `FORBIDDEN`,
`NOT_FOUND`, `COMMUNITY_NOT_FOUND`, `MEMBERSHIP_NOT_FOUND`, `COMMUNITY_NAME_TAKEN`,
`INVALID_IMAGE_PATH`, `ALREADY_MEMBER`, `ALREADY_REQUESTED`, `ALREADY_REVIEWED`,
`CANNOT_REVIEW_OWN`, `CANNOT_REMOVE_OWNER`, `CANNOT_CHANGE_OWNER`, `CANNOT_CHANGE_OWN_ROLE`,
`OWNER_MUST_TRANSFER`, `NEW_OWNER_NOT_A_MEMBER`, `USE_TRANSFER`, `USE_LEAVE`,
`NO_PENDING_REQUEST`, `INVALID_DECISION`, `DATABASE_NOT_READY`.
