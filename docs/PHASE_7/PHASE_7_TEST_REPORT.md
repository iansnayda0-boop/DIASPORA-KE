# Phase 7 — Test report

Date: 28 December 2026

## 1. Commands run and actual results

| Check | Command | Result |
| --- | --- | --- |
| Backend type check | `npm run typecheck -w backend` | Passed (exit 0) |
| Backend tests | `npm test -w backend` | **16 files, 196 tests passed** |
| Frontend type check | `npm run typecheck -w frontend` | Passed (exit 0) |
| Frontend tests | `npm test -w frontend` | **6 files, 39 tests passed** |
| Frontend production build | `npm run build -w frontend` | Passed; existing chunk-size warning (797.37 kB JS / 49.90 kB CSS) |
| Hosted notification schema | Supabase catalog queries | Passed: all 3 tables exist with RLS enabled, expected policies and indexes |
| Hosted notification privileges | `has_table_privilege` / `has_column_privilege` | Passed: anonymous access denied; authenticated notification updates limited to read/delete timestamps; outbox inaccessible |
| Hosted migration history | `supabase_migrations.schema_migrations` | Passed: `0030_phase7_notifications` (`20261228203847`) and `0033_phase7_notification_rls_initplan` (`20261228204130`) recorded |
| Supabase advisors | Security and performance advisors | No notification policy-per-row `auth.uid()` finding after `0033`; outbox no-policy notice is intentional default-deny; newly created indexes are unused until workload |

New Phase 7 tests:

- `backend/tests/phase7Validation.test.ts` (13 tests) — list query defaults and
  limits, UUID validation, preference patch validation (empty, unknown key,
  wrong type).
- `backend/tests/phase7Routes.test.ts` (8 tests) — all 8 notification and
  preference endpoints return 401 without a token.
- `backend/tests/phase7Email.test.ts` — HTML escaping, safe link paths, app URL
  building, template escaping, Resend payload, provider message id, retryable
  statuses (408/429/5xx, network), non-retryable 4xx, missing configuration.
- `backend/tests/phase7Notifications.test.ts` — display-name fallback,
  control-character stripping, message privacy, community event wording,
  moderation privacy, preference mapping, `ACCOUNT` always-on policy, default
  preferences, central `notify()` skip behaviour when the service role is not
  configured and for invalid recipient ids.
- `frontend/src/features/notifications/notificationUtils.test.ts` (4 tests) —
  safe path check, relative time formatting, query builder, category label.

Existing Phase 1–6 tests still pass unchanged (196 total backend, 39 total
frontend).

## 2. What these tests prove

- Notification routes exist and deny anonymous access.
- Validation rejects malformed inputs.
- Email rendering escapes user-controlled HTML and refuses unsafe links.
- Resend failures are classified into retryable and permanent with correct
  codes, and no provider call runs without configuration.
- Preference logic treats `ACCOUNT` as always on.
- Wording never includes message content, internal notes or reporter identity.
- The notification layer fails safely when backend keys are absent.

## 3. What was **not** run, and why

The hosted schema was accessible for migration and catalog verification.
Remaining checks require signed-in test accounts, a configured email provider,
or a browser session; those were not available here. No claim is made that
those checks passed.

| Check | Status | How to run |
| --- | --- | --- |
| Apply migration `0030` | **Passed** | Applied to hosted project; see `PHASE_7_DATABASE_CHANGES.md` |
| Optimize notification RLS predicates (`0033`) | **Passed** | Applied to hosted project; checks still use `user_id = (select auth.uid())` |
| RLS policies with two authenticated users | **Not run** | Catalog, RLS status, and grants were checked; run `docs/PHASE_7/VERIFICATION/phase7_rls_verify.sql` per user for behavioral isolation |
| Two-account integration journey (connection, community, event, message, preferences) | **Not run** | Manual API/browser journey below |
| Live Resend delivery (recipient, subject, template, link) | **Not run** | Configure Resend test sender; create one notification; run `emails:dispatch`; inspect dashboard |
| Retry/failure live check | **Not run** | Use invalid key or disconnected network for one pass; inspect outbox counts |
| Responsive browser review and screenshots | **Not run** (no browser available) | Capture at the listed viewports and save into `docs/PHASE_7/VERIFICATION/screenshots/` |
| Existing Phase 1–6 live regression | **Not run** | Repeat key flows after migration |
| Supabase Realtime notifications | **Not enabled** | Unread badge retains the 60-second polling fallback; the open list refreshes on actions or reload. Realtime publication membership is absent. |

## 4. Live two-account journey (to run after migration)

Seed two verified accounts A and B. Use the API with each access token.

1. A sends a connection request to B → expect one `CONNECTION_REQUEST` for B
   with `linkPath /people/<A>`; repeat the request → expect no second row.
2. B accepts → expect `CONNECTION_ACCEPTED` for A.
3. A requests to join an `APPROVAL` community owned by B → expect
   `COMMUNITY_JOIN_REQUEST` for B (and every approved organiser, not A).
4. B approves → expect `COMMUNITY_REQUEST_APPROVED` for A.
5. B creates a community event → expect `EVENT_CREATED` for approved members
   except B; A RSVPs → expect `EVENT_RSVP_CONFIRMED` for A; repeat RSVP → API
   rejects `ALREADY_RSVPED`, no new notification; B changes the event time →
   expect `EVENT_UPDATED` for A; B cancels → expect `EVENT_CANCELLED` for A.
6. B sends A a private message → expect `MESSAGE_RECEIVED` for A with no
   message text; B blocked by A cannot send (existing SQL guard).
7. A changes preferences (for example `emailEnabled=false` or
   `messages=false`) → new message from B creates no notification or email row.
8. A tries to read/mark/delete B's notification id → expect 404; A tries to
   update B's preferences through the API → not possible (no user id input).
9. Check `notification_email_outbox` rows: one per notified event, status
   `PENDING` then `SENT` after dispatch when Resend is configured.

## 5. Live Resend checks

Use a test address only (Resend account address or verified test domain).

- Correct recipient and sender.
- Subject equals notification title.
- Branded HTML includes Diaspora KE, body text, CTA and preference link.
- No private message content, moderation note or reporter identity.
- Disabled email preference → no outbox row.
- Wrong key → outbox row becomes `FAILED` with `EMAIL_NOT_CONFIGURED` or a safe
  `RESEND_HTTP_...` code; business operation still succeeded.

## 6. Responsive review

Viewports to check (1440×900, 1366×768, 1280×720, 768×1024, 320×700, 375×812,
390×844, 430×932):

- bell badge position and tap target
- dropdown position and scroll (fixed panel on screens under 640 px)
- no horizontal overflow in cards, filters, settings
- keyboard: Tab reaches bell, Escape closes panel and returns focus
- loading, empty and error states

Screenshots folder: `docs/PHASE_7/VERIFICATION/screenshots/{desktop,tablet,mobile}`
(created empty; no screenshots were captured because no browser was available).
