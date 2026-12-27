# Phase 3 test report

Date: 27 December 2026
State of the Supabase project: **project exists, database empty**. The project URL and the
publishable key are set in both `.env` files, and the Auth settings endpoint answers 200. The
migrations have **not** been applied, and the secret key is not set yet. So nothing that needs a
live database, a live Auth user or a live storage bucket could be run.

## Executed

| Suite | Command | Result |
| --- | --- | --- |
| Backend unit and API tests | `npm test -w backend` | 39 passed, 0 failed |
| Frontend validation tests | `npm test -w frontend` | 19 passed, 0 failed |
| Backend type-check | `npm run typecheck -w backend` | clean |
| Frontend type-check | `npm run typecheck -w frontend` | clean |
| Frontend production build | `npm run build -w frontend` | built, 621 kB JS, 15.8 kB CSS |
| API start without Supabase | `npm run dev -w backend` | starts, warns that Supabase is missing |
| `GET /api/health` | curl | 200, `integrations.supabase: false` |
| `GET /api/auth/me` without a token | curl | 401 `MISSING_TOKEN` |
| `GET /api/profiles/me` with a forged token | curl | 503 `SUPABASE_NOT_CONFIGURED` |
| `POST /api/auth/resend-verification` with a bad email | fetch test | 400 `VALIDATION_ERROR` |
| `GET /api/interests` with no project | curl | 503 `SUPABASE_NOT_CONFIGURED` |
| `/register`, `/login`, `/forgot-password` served | curl | 200, SPA HTML |

### What the backend tests cover

- `tests/auth.test.ts` (8): missing header, wrong scheme, non-JWT token, forged JWT, validation
  before any Supabase call, no secret echoed in an error.
- `tests/authorize.test.ts` (6): allowed role, blocked role, no role, role order, default deny.
- `tests/profileValidation.test.ts` (12): valid edit, empty field to null, username normalisation,
  unknown field rejected, `user_id` rejected, bio length, interest limit, privacy values, uuid and
  avatar path checks.
- `tests/rateLimit.test.ts` (5): allows up to the limit, blocks the next request with 429
  `RATE_LIMITED`, counts each key separately, sets `Retry-After`, counts again after the window.
- `tests/app.test.ts` (8): port validation and the 404 envelope, unchanged from Phase 1.

### What the frontend tests cover

- Registration schema: valid form, short password, no digit, password mismatch, bad email, missing
  agreements, missing country or city.
- Login and reset schemas.
- Password checks and strength labels.
- Profile form schema: name required, username rules, bio length, interest limit.

## Code audit before Phase 4 (27 December 2026)

A full read of the Phase 3 code found defects. All of them are fixed.

| Defect | Effect | Fix |
| --- | --- | --- |
| A missing profile row made a save a silent no-op | The member saw "Profile updated" and lost the edit | `ensureProfileRow()` runs before every profile write |
| A missing service role key made `GET /profiles/me` fail with 503 | No profile page at all, only because a picture could not be signed | Avatar signing now returns `null` and logs a warning |
| Interests were deleted, then added | A rejected interest id wiped the whole list | New ids are added first, then removed ids are deleted |
| PostgREST table errors (`PGRST205`) were reported as 500 | Wrong message when migrations are missing | Mapped to 503 `DATABASE_NOT_READY` |
| An unknown interest id gave 500 | Wrong message | Mapped to 400 `INVALID_INTEREST` |
| The sign-up trigger could fail on long metadata | Account creation failed with an opaque error | The trigger drops values outside the check range |
| `/auth/callback` and `/reset-password` exchanged the link code a second time | Confirmation or reset link could fail | One helper waits for the session; no second exchange |
| Logout left the member signed in when the server call failed | Stuck session | Local session is cleared in every case |
| No timeout on API calls | Form could spin for ever | 20 second timeout with a clear message |
| Terms and privacy checkboxes pointed to no page | Member had to accept text they could not read | `/terms` and `/privacy` pages added and linked |
| Any unknown address showed "planned for a later phase" | Confusing 404 | Plain "page not found" text |
| Public email endpoint had no limit | Inbox flood | 3 per 15 minutes per caller and address |
| Root `package.json` listed unused Supabase packages | Confusing install | Removed |

Re-run after these fixes: backend type-check clean, frontend type-check clean, 39 backend tests
pass, 19 frontend tests pass, production build passes.

Live checks after the fixes, against the real Supabase project (no tables yet):

| Check | Result |
| --- | --- |
| `GET /api/health` | 200, `integrations.supabase: true` |
| `GET /api/interests` with no tables | 503 `DATABASE_NOT_READY` (was 500 before the fix) |
| `GET /api/profiles/me` with no token | 401 `MISSING_TOKEN` |
| `POST /api/auth/resend-verification` four times | 200, 200, 200, then 429 `RATE_LIMITED` with `Retry-After: 897` |
| Same call for an unknown address | Same generic 200 message, so the endpoint does not reveal registered addresses |

## Not executed (blocked)

| Test | Why it is blocked |
| --- | --- |
| Real registration, email delivery, email verification | No Supabase project and no sending domain |
| Login, logout, session restore, expiry | Same |
| Password reset end to end | Same |
| Profile create, read, update against Postgres | Migrations not applied |
| RLS: member A cannot read or update member B | No database |
| Storage upload, replace, delete, cross-user upload | No project, no bucket |
| Avatar signed URL | No storage |
| Browser walkthrough of every page | No browser available in this environment |

The manual RLS and storage procedure is written in `docs/security/RLS_POLICIES.md`. Run it as soon
as the project exists, and replace this section with the real results. Do not mark AUTH-03,
AUTH-04, PROF-01 to PROF-05, SEC-01, SEC-02 or SEC-04 as complete before that.
