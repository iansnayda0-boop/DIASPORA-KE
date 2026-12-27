# Authentication security

## Rules the code follows

| Rule | Where |
| --- | --- |
| No passwords in application tables | Only Supabase Auth stores credentials |
| No custom login or token system | `authService.ts` calls Supabase Auth only |
| The API verifies every token | `authenticate.ts` → `auth.getUser(token)` |
| Identity comes from the token | `req.auth.id`; body and query are ignored |
| No admin claim from the client | Role read from `user_roles` with the user's token |
| Deny when the role is unknown | `authorize()` and `authorizeAtLeast()` |
| Service role key stays on the server | `config/supabase.ts`, backend `.env` only |
| Secrets never reach the browser | Only `VITE_*` public values are in the bundle |
| Errors do not leak internals | `errorHandler.ts`; generic 500 in production |
| Tokens are never logged | No log statement prints the header or token |

## Rate limiting and abuse

Supabase rate-limits sign-up, login and email sending. The resend endpoint returns a generic
answer for unknown addresses and passes a 429 through as "please wait a minute".

`POST /api/auth/resend-verification` is rate limited in the API: 3 requests per 15 minutes for each
pair of client address and email address (`backend/src/middleware/rateLimit.ts`). The counter is
kept in server memory, so it covers one server process only. Supabase Auth also applies its own
limits to sign-up, login and password reset. All other endpoints accept no unauthenticated write.

Before public deployment, add a CAPTCHA on sign-up if abuse appears, and move the limiter counter
to a shared store when more than one server instance runs.

## What a client cannot do

- Change `user_id` on a profile: the schema rejects unknown fields and RLS checks `auth.uid()`.
- Change a role: no endpoint writes `user_roles`, and no client policy allows it.
- Read a private profile: RLS returns no row; the API answers 404.
- Upload into another member's folder: the storage policy compares the folder with `auth.uid()`.
- Read a stale token: `auth.getUser` rejects an expired or invalid signature with 401.

## Checks performed in this phase

- Missing, malformed and non-JWT tokens → 401 (`backend/tests/auth.test.ts`).
- Forged token with no Supabase project → 503, never a 500 or a stack trace.
- Rate limiter allows the limit, blocks the next request, sets `Retry-After`, and counts again
  after the window → `backend/tests/rateLimit.test.ts`.
- Role matrix and default-deny → `backend/tests/authorize.test.ts`.
- Unknown fields (`role`, `user_id`) rejected → `backend/tests/profileValidation.test.ts`.

Not yet performed, because no Supabase project exists: real token expiry, RLS with two live
identities, and storage permission tests. See `docs/testing/PHASE_3_TEST_REPORT.md`.

## Production checklist

1. Turn off "Confirm email" for tests, then turn it back on. Keep it on in production.
2. Set the minimum password length to 8 in the Supabase project.
3. Set `FRONTEND_URL` to the real origin; CORS uses it.
4. Rotate the service role key if it was ever committed or pasted in a chat.
5. Add HTTPS. A session token must never travel over plain HTTP.
6. Review the Supabase auth logs for repeated failed logins.
