# RBAC implementation report

Date: 2026-12-28

Read this report as a status statement. The code is written. The static checks
pass. The database migrations and the live browser flows were **not** run in
this environment. See section 12 for what passed and what did not run.

## Status summary

| Area | Status |
| --- | --- |
| Role, permission and grant tables, seed data, constraints, indexes | Completed (code written) |
| New-user default `member` assignment | Completed (code written) |
| Database functions, RLS, write guards, audit logging | Completed (code written) |
| Backend services, middleware, input validation, routes | Completed; type-check and offline tests pass |
| Frontend authorization context, guards and admin pages | Completed; type-check and production build pass |
| Live migration run and database security test run | **Not run** (no database access) |
| Browser review of admin pages | **Not run** (no browser) |
| Real Supabase integration checks | **Not run** (no credentials) |

## 1. Original architecture findings

- Stack: React + Vite + TypeScript frontend, Express 4 + TypeScript backend,
  Supabase (Auth, Postgres, Storage).
- Identity comes from Supabase Auth. `auth.users` is the identity source.
- `profiles` has one row per account. `0006` grants table-level `update` on
  `profiles` to `authenticated`, so a role or status must not live there.
- `0003_user_roles.sql` already defined an enum role column on `user_roles`
  (`DIASPORA_MEMBER`, `COMMUNITY_ORGANISER`, `MODERATOR`, `ADMINISTRATOR`).
- `is_moderator()` and `is_administrator()` existed as role-name checks on
  `user_roles`.
- There were no permission tables, no permission checks, no role history and
  no account suspension model before migration `0028`.
- The backend verified the Supabase token and attached `role` from
  `user_roles`. Authorization was role-name based and partly frontend-facing.
- `0021` had already added `account_restrictions` and `audit_events` for the
  safety and moderation work. RBAC reuses both tables.

## 2. Final architecture

- One assignment row per user in `user_roles`. `role_id` points to `roles`.
  The old enum column is kept as a compatibility projection for older
  functions.
- Permissions are rows in `permissions`. `role_permissions` stores the grants.
  No permission is implied by a role name, except `super_admin`, which is
  defined as "all permissions" in one database rule.
- `rbac_has_permission(user, permission)` is the single permission check. It
  returns false for suspended accounts and for expired or inactive assignments.
- `get_my_rbac_context()` returns the caller's role, permissions, account
  status and active restriction. `/auth/me` uses it. The backend loads the same
  context on every authenticated request and fails closed with HTTP 503 when it
  cannot be read.
- `authorizePermission(permission)` guards each admin route. The database
  functions repeat the check.
- Frontend `AuthContext` stores the server view. `ProtectedRoute
  requirePermission` guards routes. Navigation and buttons read the same list.
- All role changes are transactional, write `role_assignment_logs` and
  `audit_events`, and reject self-assignment.

## 3. Database changes

Migration `0028_role_based_access_control.sql`:

- Tables: `roles`, `permissions`, `role_permissions`, `role_assignment_logs`.
- `user_roles` gains `role_id`, `is_active`, `expires_at`, `updated_at`.
  Existing rows are mapped to the new roles and a backfill log row is written.
- Seed roles: `super_admin`, `admin`, `moderator`, `community_organiser`,
  `verified_member`, `member`, `restricted`.
- Seed permissions and role grants (see `ROLE_BASED_ACCESS_CONTROL.md`).
- Functions: `rbac_has_permission`, `has_permission`,
  `get_my_rbac_context`, `is_my_account_suspended`,
  `is_my_messaging_restricted`, `role_management_list_users`,
  `role_management_assign_role`, `role_management_set_account_status`,
  `role_management_update_profile`, `role_management_save_role`,
  `role_management_save_permission`, `role_management_delete_role`,
  `role_management_set_permissions`, `role_management_role_history`,
  `role_management_audit`, `role_management_bootstrap_super_admin`,
  `rbac_guard_write`.
- `handle_new_user()` now inserts `user_roles (user_id, role, role_id)` with
  the `member` role.
- `is_moderator()` maps to `reports.manage`. `is_administrator()` maps to
  `users.suspend`.
- RLS enabled and table grants narrowed to read-only for `authenticated`.

Migration `0029_admin_overview.sql`:

- `role_management_overview()` returns real counts for users, roles,
  permissions and restrictions. Recent audit events are returned only to a
  caller with `audit.view`.
- `role_management_active_restrictions()` returns active restrictions with
  reason, kind and expiry. Requires `users.suspend`.

## 4. New files

- `database/migrations/0028_role_based_access_control.sql`
- `database/migrations/0029_admin_overview.sql`
- `database/tests/role_based_access_control_test.sql`
- `backend/src/middleware/accountStatus.ts` (shared account-status checks)
- `backend/src/modules/admin/admin.types.ts`
- `backend/src/modules/admin/admin.validation.ts`
- `backend/src/modules/admin/admin.service.ts`
- `backend/src/modules/admin/admin.controller.ts`
- `backend/src/modules/admin/admin.routes.ts`
- `backend/tests/adminValidation.test.ts`
- `backend/tests/adminRoutes.test.ts`
- `frontend/src/features/admin/types.ts`
- `frontend/src/features/admin/services/adminService.ts`
- `frontend/src/features/admin/pages/AdminOverview.tsx`
- `frontend/src/features/admin/pages/UserRoleManagement.tsx`
- `frontend/src/features/admin/pages/RoleManagement.tsx`
- `frontend/src/features/admin/pages/PermissionManagement.tsx`
- `frontend/src/features/admin/pages/VerificationManagement.tsx`
- `frontend/src/features/admin/pages/AccountRestrictions.tsx`
- `frontend/src/features/admin/pages/AuditLog.tsx`
- `frontend/src/features/admin/pages/RestrictedAccount.tsx`
- `frontend/src/styles/admin.css`
- `docs/roles/ROLE_BASED_ACCESS_CONTROL.md`
- `docs/roles/RBAC_IMPLEMENTATION_REPORT.md`

## 5. Modified files

- `backend/src/middleware/authenticate.ts`: loads the RBAC context, enforces
  suspension on every request except account recovery reads.
- `backend/src/middleware/authorize.ts`: added `authorizePermission()`.
- `backend/src/modules/auth/auth.service.ts`, `auth.types.ts`,
  `backend/src/types/auth.ts`: `/auth/me` returns role, permissions, account
  status and restriction.
- `backend/src/routes/index.ts`: mounts `/api/admin`.
- `backend/src/utils/supabaseErrors.ts`: maps RBAC database errors to safe
  HTTP errors.
- `frontend/src/context/AuthContext.tsx`: keeps the server authorization view
  and supports refresh after a change.
- `frontend/src/routes/ProtectedRoute.tsx`: `requirePermission` guard and
  suspended-account redirect.
- `frontend/src/routes/AppRoutes.tsx`: admin routes with permission guards.
- `frontend/src/layouts/DashboardLayout.tsx`: permission-based navigation.
- `frontend/src/types/index.ts`: `AuthMeView` includes permissions and status.
- `DEVELOPMENT_PROGRESS.md`: RBAC log.

Other Phase 5 and Phase 6 files are also modified or new in this working tree.
They are outside the RBAC change and are not listed here.

## 6. Roles implemented

`super_admin`, `admin`, `moderator`, `community_organiser`,
`verified_member`, `member`, `restricted` (reserved). See the hierarchy table in
`ROLE_BASED_ACCESS_CONTROL.md`.

## 7. Permissions implemented

Users: `users.view`, `users.edit`, `users.verify`, `users.suspend`.
Roles: `roles.view`, `roles.assign`, `roles.assign_moderator`,
`roles.assign_admin`, `roles.assign_super_admin`, `roles.assign_custom`,
`roles.create`, `roles.edit`, `roles.delete`.
Permissions: `permissions.manage`.
Moderation and content: `reports.view`, `reports.manage`, `profiles.manage`,
`communities.manage`.
Analytics and system: `analytics.view`, `settings.manage`, `audit.view`.
Member features: `member.profile`, `member.report`, `member.discover`,
`member.communities`, `member.connections`, `member.messaging`,
`member.events`, `account.status`, `support.contact`.

The full role-to-permission matrix is in `ROLE_BASED_ACCESS_CONTROL.md`.

Note: the master prompt names `users.delete`, `content.view/create/edit/delete/
moderate`, `communities.view/create`, `reports.resolve` and `analytics.export`.
The database seed uses the closest existing modules (`reports.manage` covers
report resolution; `profiles.manage` and `communities.manage` cover content and
community administration). These extra slugs can be added later through
`role_management_save_permission()` without code changes.

## 8. Security mechanisms

- Token verification with Supabase Auth on every request.
- Client-supplied user ids, role names and permission lists are never trusted.
- Permission checks at three levels: route middleware, database function, RLS.
- `SECURITY DEFINER` functions use `set search_path = pg_catalog, public`.
- Execute privileges are revoked from `public` and `anon`; only the required
  functions are granted to `authenticated`.
- `role_management_bootstrap_super_admin()` is not executable by any
  application role.
- No direct insert, update or delete grant on RBAC tables or log tables.
- `rbac_guard_write` triggers block direct table writes and suspended-account
  writes on app tables.
- Self-assignment is rejected. Admin and moderator accounts are protected from
  suspension by a non-Super-Admin.
- Last-Super-Admin removal and suspension are blocked under an advisory lock.
- Protected permission slugs cannot be granted to another role.
- `audit_events` and `role_assignment_logs` have no update path for ordinary
  administrators.
- The service-role key remains server-only.

## 9. RLS policies

- `roles`, `permissions`, `role_permissions`: read requires
  `roles.view` (or `super_admin`).
- `user_roles`: read own row only. Administrators read the directory through
  the protected function.
- `role_assignment_logs`: read by `audit.view`, `roles.view`, or the target
  user.
- `audit_events`: read requires `audit.view`.
- `account_restrictions`: read by the owner, by `users.suspend`, or for
  messaging restrictions by `reports.manage`.
- `reports`, `report_evidence`, `report_status_events`, `moderation_actions`,
  `moderation_notes`: policies now use permission checks.
- Restrictive policies deny suspended accounts access to profiles, interests,
  communities, events, connections, blocks, conversations, messages and
  reports. Each suspended account can still read its own rows.

## 10. Administrative functionality

- Overview: live counts and recent audit events.
- User directory: search, role filter, status filter, sort, pagination,
  profile preview, avatar.
- Role assignment: choose a role the actor may assign, mandatory reason,
  optional expiry, confirmation, history list. Higher roles are disabled in the
  UI and rejected by the database.
- Account status: suspend with a reason or reactivate.
- Profile edit: allowed fields only; privacy and avatar are not changed.
- Role management: create, edit, deactivate and delete custom roles; configure
  non-protected permission grants.
- Permission management: catalogue grouped by module, holders per permission,
  add permission.
- Verification management: list unverified or verified members; grant or
  remove `verified_member` for accounts with a verified email.
- Account restrictions: active list with reasons and expiry; reactivate.
- Audit log: paged, immutable history.

## 11. Tests performed

- Backend type-check: `npx tsc --noEmit` in `backend`.
- Frontend type-check: `npx tsc --noEmit` in `frontend`.
- Backend unit tests: `npm test` in `backend`.
- Frontend unit tests: `npm test` in `frontend`.
- Frontend production build: `npm run build` in `frontend`.
- No database test was run. No browser test was run.

## 12. Test results

- Backend type-check: pass.
- Frontend type-check: pass.
- Backend tests: 155 passed in 12 files, including 14 new admin route tests.
  The admin route tests prove that all 14 admin endpoints return 401 without a
  token. They do not prove a live user flow.
- Frontend tests: 35 passed in 5 files (from the Phase 6 work).
- Frontend build: pass.
- Database security script: **not run**. Run
  `database/tests/role_based_access_control_test.sql` and confirm it returns
  `RBAC database policy tests passed`.
- Live authorization scenarios (a MEMBER cannot become ADMIN, a MODERATOR
  cannot assign ADMIN, an ADMIN cannot assign SUPER_ADMIN, a suspended account
  cannot bypass restrictions, revocation is immediate): the SQL script covers
  these against the database. They were not run here.

## 13. Known limitations

- Migrations `0028` and `0029` are not applied to any database in this
  environment. Until they are applied, the admin API returns a clear "not
  ready" error.
- No live RLS or function execution test was run.
- No browser review was done. Layout at 1440, 768 and 375 px is unverified.
- A role change does not invalidate the access token. It takes effect on the
  next request because the backend reloads the role context each time.
- There is no appeal workflow form. A suspended member sees the reason and
  expiry on `/account/restricted` and has a password-recovery link. There is no
  message channel to support because no notification system exists.
- `role_management_list_users` returns one row per user. The seed guarantees one
  `user_roles` row per user. If a future change allows multiple roles per user,
  the query must group them.
- `settings.manage` exists in the catalogue but no settings screen uses it yet.
- Some permission slugs named in the master prompt map to the closest seeded
  module (see section 7).
- The avatar signing path in the user directory uses the server service-role
  key after the permission check. A failure returns HTTP 503.
- A messaging restriction cannot be ended from the admin restrictions page. It
  is ended in the moderation console.

## 14. Deployment instructions

1. Apply migrations `0001` to `0029` in order to the target Supabase project.
2. Run `database/tests/role_based_access_control_test.sql` as database owner.
   It must return `RBAC database policy tests passed`.
3. Bootstrap the first Super Admin (section 17).
4. Set backend and frontend environment variables (section 16).
5. Build and start:
   - `npm run build`
   - start the backend and serve the frontend.
6. Sign in as the Super Admin and open `/admin`.

## 15. Supabase SQL migration instructions

In the Supabase dashboard, open **SQL Editor** as the database owner and run the
files in this order:

```
database/migrations/0001_enums_and_extensions.sql
...
database/migrations/0027_moderation_target.sql
database/migrations/0028_role_based_access_control.sql
database/migrations/0029_admin_overview.sql
```

Apply `0003_event_categories.sql` from `database/seeds` if the event categories
are not present. Read every error. Do not skip `0028`: later migrations and the
admin API depend on it.

## 16. Environment configuration

Backend (`backend/.env`):

- `PORT`
- `NODE_ENV`
- `FRONTEND_URL`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only)
- `RESEND_API_KEY` (email; not used by RBAC)

Frontend (`frontend/.env`):

- `VITE_API_URL`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Never put the service-role key in a `VITE_*` variable.

## 17. Instructions for the first Super Admin account

1. Register a normal account and confirm its email address.
2. In the Supabase SQL Editor as database owner, run:

```sql
select public.role_management_bootstrap_super_admin(
  'your-verified-email@example.com',
  'Initial platform administrator'
);
```

3. Confirm the assignment:

```sql
select u.email, r.slug, ur.is_active
from public.user_roles ur
join public.roles r on r.id = ur.role_id
join auth.users u on u.id = ur.user_id
where r.slug = 'super_admin';
```

4. The function fails if a Super Admin already exists or if the email is not
   verified. It is not callable from the application. Do not use the Data API
   or a manual table edit to grant Super Admin.

## Final decision

The code and documentation are complete for the RBAC scope. The system is
**not yet verified against a live database or browser** in this environment.
Apply the migrations, run the database test script and do the browser review
before calling the system production-ready.
