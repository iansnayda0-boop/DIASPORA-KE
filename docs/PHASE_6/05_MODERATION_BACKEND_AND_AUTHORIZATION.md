# Phase 6 — Moderation backend and authorisation

## 1. Roles

Phase 6 reuses the existing source of roles: `public.user_roles`, one row per
user. No second role table exists from Phase 6.

Migration `0028` adds roles and permissions on top of `user_roles`. It also
redefines two helpers that Phase 6 introduced:

- `is_moderator(uid)` → `rbac_has_permission(uid, 'reports.manage')`
- `is_administrator(uid)` → `rbac_has_permission(uid, 'users.suspend')`

The Phase 6 policies and functions call these helpers, so they follow the RBAC
grants automatically.

## 2. Access control layers

1. `authenticate()` verifies the JWT.
2. `moderationRouter` uses `authorizePermission('reports.manage')`. A member
   without that permission gets 403 before any handler runs.
3. Each SQL function calls `assert_moderator_can_review()` or
   `is_administrator()` and raises `MODERATOR_ONLY` or `ADMIN_ONLY`.
4. RLS allows reads only to moderators for `report_evidence`,
   `moderation_notes`, `report_status_events` and `audit_events`.
5. The client route guard (`requirePermission="reports.view"`) only improves the
   experience. It is not the security boundary.

A community organiser is not a moderator. A member role cannot reach any
moderation endpoint.

## 3. Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/moderation/reports` | queue, filters, search, pagination |
| GET | `/api/moderation/reports/:id` | full review detail |
| PATCH | `/api/moderation/reports/:id/assign` | assign to a moderator (default: caller) |
| PATCH | `/api/moderation/reports/:id/status` | status change with transition check |
| POST | `/api/moderation/reports/:id/actions` | record a moderation action |
| POST | `/api/moderation/reports/:id/notes` | add a private note |
| GET | `/api/moderation/stats` | dashboard counts and recent actions |
| GET | `/api/moderation/actions` | action history |
| POST | `/api/moderation/restrictions/:id/revoke` | administrator only |

## 4. Conflict of interest

`assert_moderator_can_review()` raises `CANNOT_REVIEW_OWN_REPORT` when the
caller filed the report. The API also returns `canReview: false` so the client
can explain why the buttons are disabled. A moderator therefore cannot warn,
suspend or dismiss a report about themselves.

## 5. Actions and side effects

| Action | Side effect |
| --- | --- |
| `WARN_USER` | action row only; report → `ACTION_TAKEN` |
| `RESTRICT_MESSAGING` | new `account_restrictions` row of kind `MESSAGING` (optional expiry) |
| `SUSPEND_ACCOUNT` | new `account_restrictions` row of kind `ACCOUNT` (optional expiry) |
| `REMOVE_CONTENT` | message soft-deleted; allowed only for a MESSAGE report |
| `DISMISS_REPORT` | report → `DISMISSED` |
| `OTHER_APPROVED_ACTION` | action row with a written reason |

Every action needs a reason of 3–1000 characters. Every action writes an
`audit_events` row with the action type, target user and expiry. Previous actions
are never changed or deleted.

## 6. Account suspension

An account restriction is an application-level control. It is **not** a Supabase
Auth ban. The user can still sign in and read their data.

Enforcement:

- `is_account_suspended()` gates `start_conversation`, `send_message`,
  `submit_report`, `block_user` (via the route middleware) and the connection
  trigger.
- Express `requireActiveAccount()` fails closed with 503 if the status cannot be
  checked.
- The client `ProtectedRoute` sends a suspended member to `/account/restricted`.
- `revoke_account_restriction()` requires `is_administrator()`.

## 7. Audit

Recorded events: `BLOCK_CREATED`, `BLOCK_REMOVED`, `REPORT_SUBMITTED`,
`REPORT_ASSIGNED`, `REPORT_STATUS_CHANGED`, `MODERATION_ACTION`,
`MODERATION_NOTE_ADDED`, `RESTRICTION_REVOKED`. RBAC adds `ACCOUNT_SUSPENDED`,
`ACCOUNT_ACTIVE` and role events.

Metadata never includes message content or private notes.

## 8. Moderation history UI

`/moderation/history` lists recent actions. The detail page shows the per-report
history. Ordinary members cannot read either page or the APIs behind them.

## 9. Known limits

- There is no second-approval step for suspensions. The action is immediate and
  audited. The prompt allows this when a clear security benefit is absent.
- There is no bulk moderation and no moderator workload report.
