# Architecture decisions

This file records decisions that were not fixed by the project brief.

## AD-01: Two applications, one repository (updated in Phase 3)

The original text said there was no root workspace. That changed: the repository root now has a
`package.json` with npm workspaces for `backend` and `frontend`, plus `concurrently` to run both
with one command (`npm run dev`).

`frontend/` and `backend/` are still separate packages with their own dependencies and scripts, so
the toolchains stay apart: the API needs Node, and the client needs a bundler. The workspace only
adds one `npm install` and one start command.

## AD-02: Plain CSS with design tokens

The brief allows Tailwind CSS or organised CSS. We use plain CSS files with CSS variables for
colour, spacing, radius and shadow (`frontend/src/styles/global.css`).

Reasons: no extra build step, no plugin version risk, and the token file gives one place to change
the brand. Component styles live in small CSS files next to their components.

## AD-03: Shared response envelope

Every API response uses one shape:

- Success: `{ success: true, message, data }`
- Error: `{ success: false, message, code, details? }`

The backend builds errors only in `middleware/errorHandler.ts`. The client parses responses only in
`services/api.ts`. The type definitions exist in both packages and must stay in step.

## AD-04: Supabase client access levels

`services/supabaseClient.ts` exposes two clients:

- `createUserClient(token)` acts as the signed-in user, so Row-Level Security applies. Use it for
  normal request work.
- `getAdminClient()` uses the service role key and bypasses RLS. It is server only. Any code that
  uses it must check the user and their permissions first.

## AD-05: Error handling

Expected errors use `AppError` with an HTTP status and a code. Unexpected errors are logged and
return a generic message. In development only, the error name and message are added to `details`.
Stack traces and secrets never reach the browser.

## AD-06: Package versions

React 18 and Express 4 are pinned, because the brief does not require newer versions and these are
stable and well documented. Revisit before production if a newer major version is needed.

## AD-07: TypeScript config

The backend uses NodeNext modules with `.js` extensions in imports, so the compiled output runs on
Node. The frontend uses Bundler resolution with `noEmit`; Vite does the emit.

## AD-08: Phase 1 scope boundary

Phase 1 builds only the foundation: a running API with a health check, a running client that calls
it, environment templates, and documentation. Sign-up and log-in links point to an honest
"ComingSoon" page that names the phase that will build it. There are no fake buttons and no mock
data. Phase 3 replaced those placeholders with the real pages.

## AD-09: Profiles are created by one database trigger

Phase 2 did not exist when Phase 3 started. The `profiles` and `user_roles` rows are created by a
single trigger on `auth.users` (`handle_new_user`), in the same transaction as the account. If it
fails, the account is rolled back, so there are no half-made accounts and no duplicates.

The API does not insert profiles during sign-up. It only repairs a missing row in
`GET /api/profiles/me`, once, with the user id from the verified token. Two creators would be
harder to reason about than one trigger plus one repair path.

## AD-10: Private avatar bucket with signed URLs

`profile-avatars` is a private Supabase Storage bucket (5 MB, JPEG/PNG/WebP). The profile stores
the object path; the API returns a signed URL that lasts one hour. A public bucket would expose
pictures of private profiles to anyone with the link.

## AD-11: Phase 2 is incomplete, so Phase 3 ships only the tables it needs

Only `profiles`, `user_roles`, `interests` and `user_interests` exist. The rest of the Phase 2
schema (communities, events, messages, and so on) is not built. Phase 3 documentation says so in
plain words instead of assuming the tables exist.

## AD-12: Roles live in their own table

A role is a separate row in `user_roles`, with a composite `user_id` primary key, not a column on
`profiles`. Clients have no write policy on `user_roles`, so a profile update can never change a
role.

## AD-13: Field-level profile privacy is not implemented

The app enforces profile visibility (`PUBLIC`, `MEMBERS`, `PRIVATE`) and discoverability, because
RLS can enforce both. Per-field visibility (hide bio, city, occupation) is not built: RLS filters
rows, not columns. A React-only toggle would be a false promise, so it was left out and documented
in `docs/profiles/PROFILE_PRIVACY.md`.

## AD-14: Email and recovery links are completed by supabase-js only

The confirmation and recovery links end on `/auth/callback` and `/reset-password`. With the PKCE
flow, supabase-js reads the one-time code and exchanges it while the client starts. The pages must
not call `exchangeCodeForSession` with the same code again: the second call fails and can cancel
the first. Both pages now call one helper, `waitForSession()`, which polls `getSession()` for up to
8 seconds. See `frontend/src/features/auth/services/linkSession.ts`.

## AD-15: The public email endpoint has a small in-memory rate limit

`POST /api/auth/resend-verification` sends email without a session, so it is rate limited to 3
requests per 15 minutes for each pair of client address and email address. The counter lives in
server memory (`backend/src/middleware/rateLimit.ts`). That is enough for one server. With more
than one instance, move the counter to a shared store.

## AD-16: Every profile write creates the row first when it is missing

The sign-up trigger normally creates the profile. When it is missing, an update would match zero
rows and return success while saving nothing. `ensureProfileRow()` now runs before every profile
write, so a save is never a silent no-op. Interests are also added before the old ones are removed,
so a rejected interest id cannot wipe the current list.

## AD-17: Community creation and membership changes are SQL functions

`create_community`, `join_community`, `review_membership`, `set_member_role`,
`remove_community_member`, `leave_community`, `cancel_membership_request` and
`transfer_community_ownership` are `security definer` functions. Each reads `auth.uid()` and checks
the caller's real role.

Reasons: community creation must insert two rows atomically, and the client cannot be trusted with
`created_by`, a role or an approval status. With functions, the rules hold even if someone calls the
REST API directly with their own token. The API stays thin: it validates input and calls the
function.

## AD-18: One membership row per member, with a status machine

`community_memberships` has `unique (community_id, user_id)`. A join, a re-join after leaving and a
new request all use the same row. Duplicate requests are impossible, and the client cannot create a
second row because it has no insert policy.

## AD-19: `member_count` is a trigger-maintained counter

The dashboard and the cards need a member count for many communities at once. Counting rows per
community in the browser would be slow and would leak counts of communities the viewer cannot
read. A trigger recalculates the number from approved rows after every membership change. The
counter is never written by a client: the column is outside the update grant.

## AD-20: Private communities are unlisted, not unreachable

A private community does not appear in browse, search or the country and city counts. A member can
still open it with a direct link and see the summary, because Phase 4 has no invitation table and a
link is the only way a private community can grow. The member list, the images and every write need
membership. This is written down in `docs/communities/COMMUNITY_PRIVACY.md`.

## AD-21: Avatar and cover URLs are signed with the viewer's own token

Phase 3 signed profile avatars with the admin client, which needs the service role key. Phase 4
signs community images and profile avatars with the user-scoped client, in one `createSignedUrls`
call per page. The storage read policies already allow exactly the right viewers, so the service
key is not needed for reads. If signing fails, the image is left out and the page still loads.

## AD-22: Discovery offers no relevance ranking

The brief allows skipping a relevance score if the choice is documented. A score would have to be
invented: the data has no measured signal for it. Sorting is limited to newest and A to Z in
discovery, and to newest, A to Z and most members in communities, where `member_count` is a real
number. Ties are broken by `user_id`, so paging never repeats or skips a row.

## AD-23: Country and city filters are exact values from the database

The filter dropdowns are filled from SQL functions that group existing rows, with a count per
value. That avoids free-text spelling variants ("Germany" and "germany") and shows the member how
many matches a value has. The profile form itself still accepts free text, so the catalogue grows
from real data rather than a hard-coded list.

## AD-24 — Events use a category catalogue
Like communities, events use a catalogue table plus a foreign key. A free-text
category would drift. Ten categories are seeded in `0003_event_categories.sql`.

## AD-25 — Event capacity is enforced in SQL with a row lock
`public.rsvp_event()` locks the event row with `for update` before it counts
GOING rows. The table constraint `maximum_capacity >= attendee_count` is a
second safety net. The browser never checks capacity.

## AD-26 — Meeting links are not readable through the table grant
`online_meeting_url` is left out of the column grant on `events`. It is returned
only through `public.event_meeting_link()`, which checks that the caller manages
the event or holds a GOING RSVP.

## AD-27 — Connections use a canonical pair
`connection_requests` stores `pair_low` and `pair_high` as generated columns. A
partial unique index on active statuses rejects duplicate and reverse requests
in the database.

## AD-28 — Blocking is a compatibility boundary in Phase 5
There is no `blocks` table yet. `public.hidden_pair()` and
`backend/src/services/safety.ts` return `false`. Phase 6 replaces both bodies.

## AD-29 — Notifications and audit logging are deferred
No notification engine or audit table exists. Phase 5 documents the gap and does
not create a duplicate engine.

## AD-30 — Event and connection frontend pages are deferred
The backend, types and services for both modules are complete. The pages and
components were deferred because the database code has not been run and no
browser is available. They follow the established patterns.
