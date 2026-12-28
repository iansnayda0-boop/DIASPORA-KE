# Phase 6 — API documentation

All routes require `Authorization: Bearer <access token>` unless stated.
Responses use the shared envelope `{ success, message, data }` or
`{ success: false, code, message, details? }`.

## Messaging

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/api/conversations` | `page`, `limit` (max 50) | conversations with participant, preview, unread |
| POST | `/api/conversations` | `{ recipientId }` | conversation detail (201) |
| GET | `/api/conversations/:id` | — | conversation detail |
| GET | `/api/conversations/:id/messages` | `before`, `beforeId`, `limit` | `items` newest first, `hasMore`, `nextCursor` |
| POST | `/api/conversations/:id/messages` | `{ content }` | message (201) |
| PATCH | `/api/conversations/:id/read` | — | `{ lastReadAt }` |
| DELETE | `/api/conversations/:id/messages/:messageId` | — | `{ id, deletedAt }` |

Writes require a verified email. Messaging writes also check suspension and a
messaging restriction. The message route is rate limited.

### Errors

| Code | Meaning |
| --- | --- |
| `CANNOT_MESSAGE_SELF` | recipient is the caller |
| `MESSAGING_RECIPIENT_UNAVAILABLE` | recipient is suspended or private without a connection |
| `BLOCKED` | a block exists in either direction |
| `NOT_A_PARTICIPANT` | the caller is not in the conversation |
| `ACCOUNT_SUSPENDED` / `MESSAGING_RESTRICTED` | account restriction |
| `EMPTY_MESSAGE`, `MESSAGE_TOO_LONG` | content validation |
| `NOT_MESSAGE_SENDER`, `ALREADY_DELETED` | delete rules |

## Blocking

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/blocks` | `page`, `limit` | own blocked list |
| POST | `/api/blocks` | `{ blockedId, reason? }` | `{ blockId, blockedId, blockedAt }` (201) |
| DELETE | `/api/blocks/:userId` | — | `{ blockedId }` |

Errors: `CANNOT_BLOCK_SELF`, `ALREADY_BLOCKED`, `NOT_BLOCKED`, `USER_NOT_FOUND`.

## Reporting

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/api/reports` | `{ targetType, targetId, reason, description? }` | own report summary (201) |
| GET | `/api/reports/me` | `page`, `limit` | own reports |

`targetType` is `USER`, `PROFILE`, `MESSAGE`, `COMMUNITY` or `EVENT`.
`OTHER` needs a description of at least 10 characters. Rate limit: 10 per hour.
Errors: `TARGET_NOT_FOUND`, `CANNOT_REPORT_SELF`, `CANNOT_REPORT_OWN_MESSAGE`,
`ALREADY_REPORTED`, `NOT_A_PARTICIPANT`.

## Moderation

Requires the RBAC permission `reports.manage`.

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/api/moderation/reports` | `status`, `targetType`, `reason`, `assigned=all\|me\|unassigned`, `q`, `sort`, `page`, `limit` | queue page with total |
| GET | `/api/moderation/reports/:id` | — | full detail: reporter, reported member, target, evidence, actions, notes, history, `canReview` |
| PATCH | `/api/moderation/reports/:id/assign` | `{ moderatorId? }` | updated detail |
| PATCH | `/api/moderation/reports/:id/status` | `{ status }` | updated detail |
| POST | `/api/moderation/reports/:id/actions` | `{ actionType, reason, internalNote?, expiresAt? }` | updated detail (201) |
| POST | `/api/moderation/reports/:id/notes` | `{ note }` | updated detail (201) |
| GET | `/api/moderation/stats` | — | counts and recent actions |
| GET | `/api/moderation/actions` | `page`, `limit` | action history |
| POST | `/api/moderation/restrictions/:id/revoke` | — | `{ id }` (administrator only) |

Errors: `MODERATOR_ONLY` (SQL, mapped to 403), `ADMIN_ONLY`,
`CANNOT_REVIEW_OWN_REPORT`, `REPORT_CLOSED`, `INVALID_STATUS_TRANSITION`,
`REASON_REQUIRED`, `ACTION_NOT_VALID_FOR_TARGET`, `NOTE_REQUIRED`.

## Not implemented

There is no attachment upload, no message edit, no group conversation, no
notification endpoint and no email endpoint. No endpoint claims those features.
