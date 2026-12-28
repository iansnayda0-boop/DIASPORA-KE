# Phase 7 — API documentation

All endpoints require `Authorization: Bearer <Supabase access token>`. The
authenticated user is taken from the verified token. No endpoint accepts a
user id from the request. Responses use the shared envelope:

```json
{ "success": true, "message": "…", "data": { } }
{ "success": false, "message": "…", "code": "…", "details": [] }
```

Suspended accounts are blocked by `authenticate()` for all routes except
`/auth/me`, `/auth/status` and `/profiles/me`. A suspended user therefore
cannot call the notification endpoints; account-status email is used for that
case.

## Notifications — `/api/notifications`

### `GET /api/notifications`

Query parameters:

| Name | Type | Default | Notes |
| --- | --- | --- | --- |
| `page` | integer 1–500 | 1 | |
| `limit` | integer 1–50 | 20 | |
| `unread` | `true` \| `false` | — | `true` returns only unread rows |
| `category` | one of the 7 categories | — | exact category filter |

Returns the caller's own non-deleted notifications, newest first.

```json
{
  "items": [
    {
      "id": "uuid",
      "category": "CONNECTIONS",
      "type": "CONNECTION_REQUEST",
      "title": "New connection request",
      "body": "Amina sent you a connection request.",
      "linkPath": "/people/<user-id>",
      "isRead": false,
      "createdAt": "2026-12-28T10:00:00.000Z",
      "readAt": null,
      "relatedEntityType": "CONNECTION_REQUEST",
      "relatedEntityId": "uuid"
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1, "hasMore": false }
}
```

### `GET /api/notifications/unread-count`

Returns the real unread count (deleted rows are excluded):

```json
{ "unreadCount": 3 }
```

### `GET /api/notifications/:id`

`id` must be a UUID. Returns one own notification, or `404 NOT_FOUND` if it
does not exist, belongs to another user, or was deleted.

### `PATCH /api/notifications/:id/read`

Marks one own notification as read. Idempotent: an already-read row is
returned unchanged. Another user's id returns `404` (never `403`, so existence
is not leaked). Returns the updated notification object.

### `PATCH /api/notifications/read-all`

Marks all unread notifications of the caller as read. Other users' rows are
not touched.

```json
{ "updated": 4, "unreadCount": 0 }
```

### `DELETE /api/notifications/:id`

Soft deletes one own notification (`deleted_at`). The underlying event,
message, community or report is not changed. Returns `{ "id": "uuid" }`.
Not-found or foreign ids return `404`.

## Preferences — `/api/notification-preferences`

### `GET /api/notification-preferences`

Returns the caller's saved preferences, or platform defaults if the user has
never saved any.

```json
{
  "inAppEnabled": true,
  "emailEnabled": true,
  "connections": true,
  "communities": true,
  "events": true,
  "messages": true,
  "moderation": true,
  "system": true,
  "alwaysOnCategories": ["ACCOUNT"],
  "updatedAt": null
}
```

### `PATCH /api/notification-preferences`

Body: strict JSON object with one or more of these booleans:

`inAppEnabled`, `emailEnabled`, `connections`, `communities`, `events`,
`messages`, `moderation`, `system`.

- An empty object or an unknown key returns `400 VALIDATION_ERROR`.
- Only the caller's row is written (column + RLS enforced).
- Changes apply to future notifications; existing rows are not rewritten.
- `ACCOUNT` cannot be disabled (`alwaysOnCategories`).

Returns the saved preference object.

## Error codes

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | bad page, limit, category, id or payload |
| 401 | `MISSING_TOKEN`, `MALFORMED_TOKEN`, `INVALID_TOKEN` | missing or invalid session |
| 404 | `NOT_FOUND` | notification not found, deleted or owned by another user |
| 500 | `NOTIFICATION_STORE_ERROR` | unexpected database failure |
| 503 | `DATABASE_NOT_READY` | migration `0030` has not been applied |

## Existing endpoints affected by Phase 7

No existing route path, request shape or success response was changed. The
following endpoints now create notifications after their normal success
response is prepared:

| Endpoint | Side effect |
| --- | --- |
| `POST /api/connections/requests` | notify recipient |
| `PATCH /api/connections/requests/:id/accept` | notify original sender |
| `POST /api/communities/:id/join` | if pending, notify owners and organisers |
| `PATCH /api/communities/:id/requests/:membershipId` | notify requester of approve/reject |
| `DELETE /api/communities/:id/members/:membershipId` | notify removed member |
| `PATCH /api/communities/:id` | notify approved members of the update |
| `POST /api/communities/:id/transfer-ownership` | notify new owner |
| `POST /api/events` | notify linked community members |
| `PATCH /api/events/:id` | notify GOING attendees on material change |
| `POST /api/events/:id/cancel` | notify GOING attendees |
| `POST /api/events/:id/rsvp` | send confirmation to the caller |
| `DELETE /api/events/:id/rsvp` | send cancellation to the caller |
| `POST /api/conversations/:id/messages` | notify the other participant |
| `PATCH /api/moderation/reports/:id/status` | notify reporter on terminal status |
| `POST /api/moderation/reports/:id/actions` | notify reporter and affected member |
| `PATCH /api/admin/users/:id/status` | notify target user of account suspension or restoration |
