# Role-based access control

## 1. How it works

Authentication answers "Who is using Diaspora KE?". Authorization answers
"What may this person do?".

Supabase Auth proves identity. The database decides permissions. The frontend
only shows or hides controls to improve the experience. It is not a security
boundary.

The authorization flow is:

1. Supabase Auth checks the credentials and returns a session token.
2. The backend calls Supabase Auth to verify the token. It never trusts a user
   id, role name or permission list from the request body.
3. The backend runs `get_my_rbac_context()` with the user's token. This
   function reads the active role from `user_roles`, the role's grants from
   `role_permissions`, and any active account restriction from
   `account_restrictions`.
4. The route middleware checks the resolved permission with
   `authorizePermission()`. A missing permission returns HTTP 403.
5. Each database function re-checks the permission with
   `rbac_has_permission()`. The rule applies again inside the database.
6. Row Level Security limits which rows the user can read or write.
7. The frontend `AuthContext` stores the server view (`/auth/me`). Routes use
   `ProtectedRoute requirePermission`. Navigation and buttons use the same
   permission list.
8. Sensitive actions write `audit_events` and `role_assignment_logs` rows.

The same rule applies at every layer: deny by default, allow only when the
database confirms the permission.

## 2. Main components

| Component | Role |
| --- | --- |
| `auth.users` | Identity source. One row per account. |
| `profiles` | Public member profile. One row per account. |
| `roles` | Role definitions. System and custom roles. |
| `permissions` | Permission catalogue. Slugs use `module.action`. |
| `role_permissions` | Many-to-many grant table. |
| `user_roles` | One assignment per account. `role_id` is the active role. The old `role` column is kept as a compatibility projection. |
| `role_assignment_logs` | History of role changes. Append-only. |
| `audit_events` | Security-sensitive actions. Append-only. |
| `account_restrictions` | Account and messaging restrictions. Separate from roles. |
| `rbac_has_permission()` | Internal permission check. It returns false for a suspended account. |
| `get_my_rbac_context()` | Returns role, permissions, account status and restriction for the caller. |
| `role_management_*` functions | Protected administrative operations. |

`handle_new_user()` inserts a new `profiles` row and a `user_roles` row with the
`member` role. Public registration never grants an administrative role.

## 3. Role hierarchy

The roles are defined explicitly. A higher role does not inherit another role
by name. Each role gets only the grants listed in the seed data.

| Role | Purpose | Key limits |
| --- | --- | --- |
| `super_admin` | Full platform administration. | Protected by the last-Super-Admin guard. Cannot assign itself. Cannot be given an expiry. |
| `admin` | General administration. | Cannot assign `admin` or `super_admin`. Cannot change roles or permissions. Cannot change a protected permission. |
| `moderator` | Reports and content moderation. | Cannot assign roles. Cannot suspend accounts. |
| `community_organiser` | Community management. | Cannot manage users or roles. No messaging permission. |
| `verified_member` | A verified member. | Standard member permissions plus messaging. |
| `member` | Default role for new accounts. | No administrative access. |
| `restricted` | Reserved status role. | Not assignable. Suspension uses `account_restrictions`. |

Verification is separate from administration. `users.verify` lets an authorized
user grant `verified_member`. It never grants `admin` or `super_admin`.

## 4. Permission matrix

`su` = `super_admin`, `ad` = `admin`, `mo` = `moderator`, `co` =
`community_organiser`, `vm` = `verified_member`, `me` = `member`.

`super_admin` has every permission by a system rule in
`rbac_has_permission()`. This rule cannot be removed through the UI.

| Permission | su | ad | mo | co | vm | me |
| --- | --- | --- | --- | --- | --- | --- |
| `users.view` | yes | yes | — | — | — | — |
| `users.edit` | yes | yes | — | — | — | — |
| `users.verify` | yes | yes | — | — | — | — |
| `users.suspend` | yes | yes | — | — | — | — |
| `roles.view` | yes | yes | — | — | — | — |
| `roles.assign` | yes | yes | — | — | — | — |
| `roles.assign_moderator` | yes | yes | — | — | — | — |
| `roles.assign_admin` | yes | — | — | — | — | — |
| `roles.assign_super_admin` | yes | — | — | — | — | — |
| `roles.assign_custom` | yes | — | — | — | — | — |
| `roles.create` | yes | — | — | — | — | — |
| `roles.edit` | yes | — | — | — | — | — |
| `roles.delete` | yes | — | — | — | — | — |
| `permissions.manage` | yes | — | — | — | — | — |
| `profiles.manage` | yes | yes | — | — | — | — |
| `communities.manage` | yes | yes | — | yes | — | — |
| `reports.view` | yes | yes | yes | — | — | — |
| `reports.manage` | yes | yes | yes | — | — | — |
| `analytics.view` | yes | yes | — | — | — | — |
| `settings.manage` | yes | — | — | — | — | — |
| `audit.view` | yes | yes | yes | — | — | — |
| `member.profile` | yes | yes | yes | yes | yes | yes |
| `member.report` | yes | yes | yes | yes | yes | yes |
| `member.discover` | yes | yes | yes | yes | yes | yes |
| `member.communities` | yes | yes | yes | yes | yes | yes |
| `member.connections` | yes | yes | yes | yes | yes | yes |
| `member.messaging` | yes | — | — | — | yes | — |
| `member.events` | yes | yes | yes | yes | yes | yes |
| `account.status` | yes | yes | yes | yes | yes | yes |
| `support.contact` | yes | yes | yes | yes | yes | yes |

`settings.manage` has no default grant. Only `super_admin` holds it.

Protected permission slugs: `roles.create`, `roles.edit`, `roles.delete`,
`roles.assign_admin`, `roles.assign_super_admin`, `roles.assign_custom`,
`permissions.manage`. `role_management_set_permissions()` rejects a request
that includes any of them.

Role-specific assignment rules in `role_management_assign_role()`:

| Target role | Permission required |
| --- | --- |
| `member` | `roles.assign` |
| `verified_member` | `users.verify` |
| `moderator` | `roles.assign_moderator` |
| `admin` | `roles.assign_admin` |
| `super_admin` | `roles.assign_super_admin` |
| custom role | `roles.assign_custom` |

## 5. Account status and suspension

Suspension is stored in `account_restrictions` with `kind = 'ACCOUNT'`. It is
not a role.

- `rbac_has_permission()` returns false when an account is suspended.
- `get_my_rbac_context()` returns `accountStatus: 'SUSPENDED'` and an empty
  permission list.
- The backend `authenticate()` middleware returns HTTP 403
  `ACCOUNT_SUSPENDED` for suspended accounts, except for the account-recovery
  reads (`/auth/me`, `/auth/status`, `/profiles/me`).
- Restrictive RLS policies hide other members' rows from a suspended account.
- The sidebar and routes send a suspended account to `/account/restricted`.
- This page shows the reason and expiry and offers account recovery and logout.

The database test confirms that suspension takes effect on the next request,
without waiting for the token to expire.

## 6. Administration module

Pages live in `frontend/src/features/admin/pages`. Each page is guarded by a
route permission.

| Page | Path | Route permission | Main actions |
| --- | --- | --- | --- |
| `AdminOverview` | `/admin` | `users.view` | Live account, role, permission and restriction counts. Recent audit events. Links filtered by permission. |
| `UserRoleManagement` | `/admin/users` | `users.view` | Search, filter, sort and page users. Open details. Change role. Suspend or reactivate. Edit allowed profile fields. View role history. |
| `VerificationManagement` | `/admin/verifications` | `users.view` | List unverified or verified members. Grant or remove `verified_member`. Requires `users.verify`; email must be verified. |
| `RoleManagement` | `/admin/roles` | `roles.view` | Create custom roles. Edit role details. Deactivate or delete custom roles. Configure non-protected permission grants. |
| `PermissionManagement` | `/admin/permissions` | `roles.view` | Search the permission catalogue by module. See which roles hold each permission. Add permissions when `permissions.manage` is held. |
| `AccountRestrictions` | `/admin/restrictions` | `users.suspend` | List active account and messaging restrictions with reasons and expiry. Reactivate an account. |
| `AuditLog` | `/admin/audit` | `audit.view` | Page through audit events. |

The backend routes are in `backend/src/modules/admin/admin.routes.ts`. Every
route calls `authenticate()` and then `authorizePermission()` with the exact
permission for the action.

The database functions repeat the permission check. A crafted HTTP request
cannot bypass the backend check, and a crafted database call cannot bypass the
function check.

## 7. Failure handling

- If the RBAC context cannot be loaded, the backend returns HTTP 503
  `AUTHORIZATION_UNAVAILABLE`. The request is denied.
- If migration `0028` is missing, the admin service returns a clear "not ready"
  error. It does not fall back to a frontend-only role check.
- A role change or suspension cancels no active session. The next request loads
  the new role and status from the database. A revoked permission stops working
  at once.
- `role_management_overview()` returns recent audit events only to a caller
  with `audit.view`. Other callers get an empty list.
- A failed permission change reloads the role list, so the UI does not keep an
  unsaved optimistic state.

## 8. Database deployment

RBAC is implemented by `database/migrations/0028_role_based_access_control.sql`
and `0029_admin_overview.sql`. They depend on migrations `0001` through `0027`.
Apply migrations `0001` through `0029` in order.

If applying migrations manually, run each file in the Supabase SQL Editor as the
database owner. Do not expose a service-role or secret key in the frontend. The
backend uses its server-only service-role key only to generate signed
profile-avatar URLs after the caller has passed the directory permission check.

## 9. Bootstrap the first Super Admin

After migration `0028` succeeds, use the SQL Editor as the database owner to
bootstrap a verified account:

```sql
select public.role_management_bootstrap_super_admin(
  'verified-admin@example.com',
  'Initial platform administrator'
);
```

The function refuses unverified accounts and refuses to run once a Super Admin
assignment exists. It is not executable by `anon`, `authenticated`, or
`service_role`; never grant it to an application client. Confirm the result
before signing in:

```sql
select u.email, r.slug, ur.is_active
from public.user_roles ur
join public.roles r on r.id = ur.role_id
join auth.users u on u.id = ur.user_id
where r.slug = 'super_admin';
```

Do not grant Super Admin by editing a user's row through the Data API. Normal
assignments must use the permission-checked role-management API.

## 10. Database checks

Run `database/tests/role_based_access_control_test.sql` as the database owner
after applying migrations `0001`–`0029`. It creates temporary test accounts,
checks role permissions, role-assignment boundaries, account suspension,
overview access, restriction reads and direct-table-write denial, then rolls
the transaction back. A successful run returns
`RBAC database policy tests passed`.

The script does not test concurrent Super Admin changes; those operations use
a transaction-scoped advisory lock to serialize bootstrap, assignment, and
suspension changes. Complete live RLS and application checks against a
non-production Supabase project before production deployment.
