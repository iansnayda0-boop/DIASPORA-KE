# Backend Connectivity and Supabase Configuration Report

Date: 2026-12-31

## Status summary

- **COMPLETED AND VERIFIED**
  - Frontend now accepts `VITE_SUPABASE_ANON_KEY` or `VITE_SUPABASE_PUBLISHABLE_KEY`, validates the URL and refuses secret/service-role keys.
  - Single shared Supabase client with a safe disabled state when configuration is missing.
  - Central API configuration (`frontend/src/services/config.ts`) and clear `CONFIGURATION_ERROR` when the build has no API address.
  - Build-time validation in `frontend/vite.config.ts` stops a production build when Supabase or API variables are missing or invalid.
  - GitHub Pages workflow injects secrets, validates them, runs frontend tests and stops before deployment if values are missing or point to localhost.
  - Backend `/api/health` now probes the real Supabase database, auth and storage endpoints with the public key and reports component states.
  - Homepage system status shows Operational / Partially operational / Degraded / Temporarily unavailable / Configuration error / Checking connectivity, with manual retry, one automatic retry, and no overlapping checks.
  - `statusService` no longer reads Supabase environment variables directly.
  - Backend build, typecheck, frontend typecheck, frontend build, frontend tests (78) and focused backend tests passed.
  - Local backend health check against the configured Supabase project returned `overallStatus: operational` with database/auth/storage checks reachable (HTTP 401 on `profiles` with public key is PostgreSQL `42501 permission denied`, which proves the database answered under RLS).
  - A production build with `frontend/.env` removed fails with a clear missing-configuration error (verified).

- **IMPLEMENTED BUT NOT YET VERIFIED**
  - GitHub Pages deployment with real repository secrets has not been run from this workspace.
  - Deployed page browser tests, registration/login on the GitHub Pages URL, and mobile layout checks were not run.
  - Hosted backend health check has not been run because no hosting account/URL is available here.

- **REQUIRES MANUAL CONFIGURATION**
  - Add GitHub repository secrets and deploy the backend.
  - Configure Supabase Auth URLs and backend environment variables.
  - Apply pending database migrations 0057 (messaging) and 0058 (events) if not already applied.

- **BLOCKED**
  - Pushing/deploying to GitHub and setting repository secrets require the repository owner's GitHub access.
  - No browser is available here for end-to-end UI tests.

## Root causes

1. `frontend/.github/workflows/pages.yml` (`.github/workflows/pages.yml`) built the frontend on GitHub Pages without injecting `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` or `VITE_API_URL`. Vite therefore baked in no Supabase values. Registration showed “Supabase is not configured”.
2. `frontend/src/services/api.ts` defaulted `API_URL` to `http://localhost:5000/api` when `VITE_API_URL` was missing. On GitHub Pages that address is the visitor's own machine, so every API request failed with “Cannot reach the server. Check your connection.”
3. The app uses **both** Supabase (auth, storage, realtime) and a separate Express API hosted under `/api`. GitHub Pages can host only the static frontend. The Express API must run on a Node-capable host and its public URL must be supplied as `VITE_API_URL`.
4. The old `/api/health` only checked whether the API process answered and whether env vars were non-empty. It did not check database, auth or storage reachability. The homepage showed generic network errors for all failures.
5. Multiple modules read Supabase env vars separately, and the old client used placeholder credentials when unconfigured.

## Files modified

- `.github/workflows/pages.yml`
- `frontend/src/services/config.ts` (new)
- `frontend/src/services/supabase.ts`
- `frontend/src/services/api.ts`
- `frontend/src/features/status/services/statusService.ts`
- `frontend/src/components/ConnectionStatus.tsx`
- `frontend/src/styles/home.css`
- `frontend/src/types/api.ts`
- `frontend/src/features/auth/services/authService.ts`
- `frontend/vite.config.ts`
- `frontend/.env.example`
- `frontend/.env.production.example` (new)
- `backend/src/routes/health.routes.ts`
- `backend/tests/phase4Routes.test.ts`
- `README.md`
- `docs/deployment/BACKEND_CONNECTIVITY_REPORT.md` (new)

Database migrations from the previous tasks also exist in the workspace and must be applied if still pending: `0057_messaging_complete_repair.sql`, `0058_events_complete_repair.sql`.

## Required frontend environment variables

Local development (`frontend/.env`, ignored by git):

| Variable | Example |
| -------- | ------- |
| `VITE_API_URL` | `http://localhost:5000/api` |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | public publishable/anon key |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | optional alias for the same public key |

Production uses GitHub repository secrets instead of a committed `.env`.

## GitHub repository secrets

Repository -> Settings -> Secrets and variables -> Actions -> New repository secret:

1. `VITE_SUPABASE_URL` = `https://<project-ref>.supabase.co`
2. `VITE_SUPABASE_ANON_KEY` = public publishable key (`sb_publishable_...`) or legacy anon key
   - Alternatively set `VITE_SUPABASE_PUBLISHABLE_KEY` instead of `VITE_SUPABASE_ANON_KEY`.
3. `VITE_API_URL` = `https://<your-hosted-backend>/api` (must not be localhost)

The workflow triggers on pushes to `main`, `master` or `chore/harden-gitignore`, and on manual `workflow_dispatch`. It runs frontend tests, builds with the injected values, and fails early if a required secret is missing or `VITE_API_URL` points to localhost.

## Backend hosting requirements

Host the `backend` workspace on a Node-capable service (Render, Railway, Fly.io, etc.):

- Build command: `npm install && npm run build -w backend` (or from `backend`: `npm install && npm run build`)
- Start command: `npm start -w backend` (or from `backend`: `npm start`)
- Environment:
  - `NODE_ENV=production`
  - `PORT` (set by host if required)
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never in frontend)
  - `FRONTEND_URL=https://<owner>.github.io` (CORS origin, no path)
  - `APP_BASE_URL=https://<owner>.github.io/DIASPORA-KE/`
  - `EMAIL_FROM`, `RESEND_API_KEY` if email notifications are enabled
- Verify `GET https://<your-hosted-backend>/api/health` returns `overallStatus: operational`.

## Supabase Auth configuration

Authentication -> URL Configuration:

- Site URL: `https://<owner>.github.io/DIASPORA-KE/`
- Redirect URLs:
  - `http://localhost:5173/auth/callback`
  - `http://localhost:5173/reset-password`
  - `https://<owner>.github.io/DIASPORA-KE/auth/callback`
  - `https://<owner>.github.io/DIASPORA-KE/reset-password`

Confirm email provider is enabled, email confirmation is on, and the confirmation email template includes `{{ .ConfirmationURL }}`.

## Checks performed

Passed:
- `npm run typecheck -w backend`
- `npm run typecheck -w frontend`
- `npm run build -w backend`
- `npm run build -w frontend`
- `npm test -w frontend` -> 11 files, 78 tests passed
- `npx vitest run tests/phase4Routes.test.ts tests/phase8AdvancedConnectivity.test.ts --root backend` -> 2 files, 56 tests passed
- Local API health probe with backend `.env`: `overallStatus: operational`; database, auth and storage reachable.
- Missing-config production build check failed as intended with the three missing-variable messages.

Not performed:
- Real GitHub Actions run, GitHub Pages deployment and production URL browser tests.
- Two-account registration/login/email verification against the deployed URL (email delivery depends on Supabase dashboard settings).
- Database migration execution against the live project (no database connection in this workspace).

## Exact manual steps

1. Deploy the Express backend to a Node host with the backend environment variables above.
2. Open `https://<your-hosted-backend>/api/health` and confirm `overallStatus` is `operational`.
3. In GitHub repository settings, add the three secrets (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`).
4. In Supabase Auth URL Configuration, add the production callback and reset URLs.
5. Push to the deploy branch (or run the workflow manually from the Actions tab).
6. Open the GitHub Pages site. Check the homepage System status card shows Operational.
7. Open `/register` and create an account; confirm the verification email arrives and the callback lands on the dashboard.
8. Log in, log out, and refresh to confirm session persistence.
9. Run the two-account checks for discovery, profiles, messaging, notifications, communities and events.
