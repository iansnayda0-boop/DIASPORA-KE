# Phase 7 — Email configuration (Resend)

## 1. Environment variables (backend only)

Add to `backend/.env` (never to frontend files):

```env
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxx
EMAIL_FROM=Diaspora KE <notifications@your-verified-domain.tld>
APP_BASE_URL=http://localhost:5173
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `RESEND_API_KEY` | for sending | Resend secret API key. If empty, outbox rows stay `PENDING` and no email is sent. |
| `EMAIL_FROM` | for sending | Verified Resend sender. If empty, email is treated as not configured. |
| `APP_BASE_URL` | recommended | Public web address used in email links. Falls back to `FRONTEND_URL`, then `http://localhost:5173`. |

The backend reads these in `backend/src/config/env.ts`. The key is used only
in `resend.provider.ts` in the `Authorization` header to Resend. It is never
returned, logged or sent to the browser. Vite frontend variables never include
it.

## 2. Resend setup steps

1. Create a Resend account and add the domain you will send from.
2. Add the DNS records Resend shows (SPF, DKIM) and wait for verification.
3. Create an API key with sending permission. Copy it once.
4. Put the key in `backend/.env` as `RESEND_API_KEY`.
5. Set `EMAIL_FROM` to a sender on the verified domain.
6. Set `APP_BASE_URL` to the deployed frontend URL (for local tests use the
   Vite address).
7. Restart the backend.
8. Confirm startup/health: `GET /api/health` reports `email: true` when the key
   is configured.
9. Check the queue: `npm run emails:dispatch -w backend -- --stats`.

Local note: the Resend test sender `onboarding@resend.dev` can only send to
your own Resend account address. Use a verified domain or Resend test rules for
test recipients. Never send test email to real members.

## 3. Delivery model

- Business write succeeds → notification row → outbox row (`PENDING`).
- A non-blocking pass claims rows (`PENDING → PROCESSING`) and calls Resend.
- Success: `SENT`, `sent_at`, `provider_message_id` stored. `SENT` means Resend
  accepted the message. Final delivery confirmation through Resend webhooks is
  not implemented, so the system does not claim provider-confirmed delivery.
- Transient error (network, timeout, HTTP 408/429/5xx): retry after 1 min, then
  2 min, up to `max_attempts = 3`. `next_attempt_at` is updated; the row goes
  back to `PENDING`.
- Permanent error (other 4xx, recipient without email, configuration missing at
  send time): `FAILED` with a short safe `last_error`.
- Stale `PROCESSING` rows older than 10 minutes are recovered on the next pass.
- Duplicate prevention: unique `notification_id` and unique `dedupe_key`
  (which includes the recipient id) in the outbox.

## 4. Queue commands

Run from the repository root:

```bash
npm run emails:dispatch -w backend              # one pass
npm run emails:dispatch -w backend -- --loop    # pass every 60 seconds
npm run emails:dispatch -w backend -- --stats   # queue counts only
```

The script uses `backend/.env`. It prints counts and safe status codes only; it
does not print email addresses, message content or keys.

## 5. Templates

One branded responsive template is rendered for every notification:
`backend/src/modules/email/templates/base.template.ts` with
`notification.template.ts`.

Each email contains:

- Diaspora KE header and footer
- clear subject as the heading
- notification text (escaped, plain text with line breaks)
- call-to-action button and full link when the notification has a safe link
- plain-text alternative
- link to `/settings/notifications` to manage preferences

Unsubscribe: the product uses per-category email preferences rather than a
mailing-list unsubscribe link. Every email links to those settings. Transactional
account-status email is always sent and cannot be disabled.

## 6. Failure isolation

Email delivery never runs inside the business transaction. `notify()` and every
trigger catch errors. If Resend is down, blocked or misconfigured:

- the community join, connection, event, message, moderation or admin action
  still succeeds,
- the in-app notification is still created,
- the outbox row stays `PENDING` for retry (or becomes `FAILED` after limit).

## 7. Testing email safely

Do not point tests at real member addresses. Options:

- Run provider tests with the injected fake `fetch` in
  `backend/tests/phase7Email.test.ts` (no network).
- For live checks, use addresses on the Resend account or a verified test
  domain and check the Resend dashboard by message id.
