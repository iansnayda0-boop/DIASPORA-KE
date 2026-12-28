# Phase 7 — Security and privacy review

## 1. Threats checked in code

| Threat | Control | Verified by |
| --- | --- | --- |
| Unauthorised notification access | Every route uses `authenticate()`; repository filters by `viewer.id`; RLS select policy `user_id = auth.uid()` | Route 401 tests; SQL RLS check script (to run live) |
| IDOR / cross-account read | `findOwnNotification` uses `id` and `user_id`; foreign id returns 404, not 403 | Code review; live two-user check pending |
| Cross-account mark read / delete | Update queries filter by `user_id`; column-level update grant allows only `read_at` and `deleted_at`; RLS update policy | Code review; live check pending |
| Cross-account preference change | Preferences API never takes a user id; RLS own-row insert/update policies | Code review; live check pending |
| Arbitrary notification injection | No insert grant or policy for `authenticated` or `anon`; backend inserts with service role only; no endpoint accepts recipient ids from input | Migration grants; live check pending |
| User impersonation | Identity comes from `request.auth.id` set by verified token; request body/query user ids ignored | Existing auth middleware tests + route tests |
| Email outbox manipulation | No client grants or policies on `notification_email_outbox` | Migration |
| Service-role key exposure | Used only in backend modules; never imported in frontend; not returned in responses | Grep + frontend build (key absent) |
| Resend key exposure | Read in backend env only; used only in provider Authorization header; never logged; no secrets in `last_error` | Code review; provider tests |
| HTML email injection | All titles, names, community titles and event titles pass `escapeHtml`; plain-text alternative uses raw text | `phase7Email.test.ts` |
| Notification injection into UI | React renders text nodes; links checked with `isSafeAppPath` | `notificationUtils.test.ts` |
| Unsafe redirect / open link | Server builds links only from UUIDs with fixed prefixes; DB check constraint; email `safeLinkPath` rejects external URLs and `//`; frontend re-validates | Template and email tests |
| Duplicate notification attacks | Unique `(user_id, dedupe_key)`; dispatcher stops before email when duplicate; unique outbox `notification_id` and `dedupe_key` | Code review; live dedupe check pending |
| Excessive email requests | Preference checks; message batching per minute; retry cap 3; backoff; single claim per row; dispatch limit per pass | Code review |
| Email to invalid recipient | Recipient ids come from trusted DB rows; email resolved with `auth.admin.getUserById`; missing email marks row `FAILED` | Code review |
| Private message disclosure | Body text is never copied; notification says only "sent you a private message" | `phase7Notifications.test.ts` |
| Blocked pair notifications | Messaging/connection SQL functions reject blocked pairs before the trigger runs | Existing SQL guard code |
| Moderation note / reporter leak | Templates never read `internal_note`, notes or reporter identity; only official `reason` is included for actions on the member | `phase7Notifications.test.ts` |
| Community privacy leak | Organiser notification goes only to approved OWNER/ORGANISER rows; update goes to approved members; text includes only the community name | Code review |
| Private event leak | Event notifications go only to `GOING` attendees or approved community members; link points to an existing page the recipient can access | Code review |
| Suspended account access | Existing `authenticate()` blocks notification routes for suspended users; account-status email is the channel | Existing middleware |
| Account notifications silenced | `ACCOUNT` category ignores preferences; always in-app and email | `phase7Notifications.test.ts` |
| Sensitive logging | Logs contain trigger label and error code only; no message content, email address or key | Code review |

## 2. Security design notes

- Ownership is enforced at two layers: controller/repository always filters on
  the verified user id, and RLS policies enforce the same rule at the database.
- Writes that need another user's row (recipient notification insert) use the
  service role inside the backend after a successful, server-verified business
  operation. The frontend cannot reach that path directly.
- All inputs are validated with Zod:
  - list query (`page`, `limit`, `unread`, `category`)
  - notification id UUID
  - preference patch (strict object, booleans only, at least one field)
- Error messages do not confirm existence of another user's notification.
- The database constrains link shape (`^/...`, no `//`), lengths and type
  format, so malformed backend data cannot create an external redirect.

## 3. Known gaps / residual risks

1. **Live RLS verification is pending.** The SQL script
   `docs/PHASE_7/VERIFICATION/phase7_rls_verify.sql` was written but not run,
   because this environment has no authorised Supabase access.
2. **Email body uses plain line breaks with `<br />`** after escaping; no rich
   formatting is allowed, which removes an injection surface.
3. **Provider final-delivery confirmation** (Resend webhooks) is not
   implemented. `SENT` means provider acceptance only.
4. **Rate limiting** on notification endpoints: existing global limiter is not
   present (noted before Phase 7). Per-request writes are idempotent and reads
   are paginated. Add a general limiter before public deployment.
5. **Notification wording from moderation reason**: the official `reason`
   field is shown to the affected member (same as the existing moderation
   action record). Moderators must not paste internal-only text there; internal
   notes stay in `internal_note`, which is never read by the notification code.
6. **Admin account status change**: a notification is sent to the target user
   after the RPC succeeds. If the notification insert fails, the status change
   still stands (intended) and the failure is logged with a safe code.
