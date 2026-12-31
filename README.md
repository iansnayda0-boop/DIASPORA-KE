# Diaspora KE

A community platform for Kenyans living abroad. Members set their current country and city, pick
interests, then find people, communities and events near them.

- Institution: Tom Mboya University
- Team: Group 1 – The Originals
- Current status: the repository contains application code for authentication, profiles,
  discovery, communities, events, connections, messaging, safety, moderation, administration,
  notifications, and newer social features. Type checks and production builds are available;
  browser acceptance and database-backed RLS checks remain separate requirements.
- Database status: local migrations run from `0001` through `0044`. Remote status is unverified:
  the older progress log and the later database report use different deployment checkpoints and
  chunk names. Read [the system repair audit](docs/reports/SYSTEM_REPAIR_AUDIT.md) and reconcile
  the target project's migration history before applying anything; never rerun recorded changes.

## Stack

| Layer    | Tools                                                                  |
| -------- | ---------------------------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, React Router, React Hook Form, Zod, Lucide  |
| Backend  | Node.js, Express 4, TypeScript, Zod, REST                              |
| Database | Supabase PostgreSQL with Row-Level Security                            |
| Auth     | Supabase Auth (email and password, email verification, password reset)  |
| Storage  | Supabase Storage, private avatar, post-media, and identity-document buckets |
| Email    | Supabase Auth emails and optional Resend notification delivery          |

## Project structure

```text
.
├── backend/
│   └── src/
│       ├── config/          env loading, Supabase clients
│       ├── middleware/      authenticate, authorize, validateRequest, error handler
│       ├── modules/
│       │   ├── auth/        me, status, resend verification
│       │   ├── profiles/    profile, privacy, avatar, interests
│       │   ├── discovery/   people search, filters, public profile
│       │   └── communities/ creation, membership, roles, images
│       ├── routes/          route groups (health, auth, profiles, interests, discovery, communities)
│       ├── services/        Phase 1 re-exports
│       ├── types/           auth types and Express request augmentation
│       ├── utils/           response envelope, AppError, asyncHandler
│       ├── tests/           Vitest + real HTTP requests
│       ├── app.ts
│       └── server.ts
├── frontend/
│   └── src/
│   ├── components/      common UI, feedback, authenticated navigation menu
│       ├── context/         AuthContext
│       ├── features/
│       │   ├── auth/        pages, components, service, validation
│       │   ├── profiles/    pages, components, service, validation
│       │   ├── discovery/   Discover People, Public Profile, filters
│       │   └── communities/ browse, create, details, manage, my communities
│       ├── layouts/         AuthLayout, DashboardLayout, SiteLayout
│       ├── pages/           Home, Dashboard
│       ├── routes/          AppRoutes, ProtectedRoute, PublicRoute
│       ├── services/        API client, Supabase client
│       ├── styles/          design tokens and component CSS
│       └── types/
├── database/
│   ├── migrations/          0001 to 0044 (run in numeric order)
│   ├── seeds/               interests, community categories, event categories, taxonomy
│   ├── policies/ triggers/ functions/   pointers to the migrations
│   └── documentation/       ERD, schema, security notes
└── docs/
    ├── authentication/      architecture, registration, verification, recovery
    ├── profiles/            management, privacy
    ├── discovery/           discovery, search and filters, visibility
    ├── communities/         management, membership, roles, privacy
    ├── database/            Phase 4 schema changes and RLS policies
    ├── api/                 discovery and community API reference
    ├── inspection/          Phase 4 inspection report
    ├── reports/             Phase 4 completion report
    ├── security/            auth security, RLS policies
    ├── testing/             Phase 3 and Phase 4 test reports
    └── decisions.md         architecture decision record
```

## Requirements

- Node.js 20 or newer (tested on Node 26)
- npm 10 or newer
- A Supabase project (free tier is enough)

## Setup

### 1. Install

From the repository root:

```bash
npm install
```

### 2. Set up Supabase (manual)

1. Create a project at supabase.com and wait for it to finish starting.
2. Check the project's migration history before applying SQL. For a fresh database, run every
   file in `database/migrations/` from `0001` through `0044` in ascending numeric order. For an
   existing database, reconcile the migration history first and apply only changes confirmed to be
   missing. Current remote status is unverified; the available project reports disagree on the
   deployed migration names. Migration `0044` repairs trusted server-role SQL privileges without
   changing data or disabling RLS.
3. After the schema migrations, run the applicable SQL seeds from `database/seeds/`. The files are
   documented as safe to rerun. Apply `0003_community_taxonomy.sql` after migrations `0031` and
   `0032`.
4. Authentication → URL Configuration:
   - Site URL: `http://localhost:5173`
   - Redirect URLs: `http://localhost:5173/auth/callback` and
     `http://localhost:5173/reset-password`
5. Authentication → Providers → Email: keep **Confirm email** on. Set the minimum password length
   to 8.
6. Authentication → Email Templates: keep `{{ .ConfirmationURL }}` in the confirmation and reset
   emails. Make both mention Diaspora KE.
7. Project Settings → API: copy the project URL, the publishable (anon) key and the secret
   (service role) key.

Full details: `docs/authentication/EMAIL_VERIFICATION.md` and
`database/documentation/DATABASE_SCHEMA.md`.

### 3. Environment files

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Fill both files. See the tables below.

## Run

```bash
npm run dev
```

API at `http://localhost:5000`, client at `http://localhost:5173`.

## Verify

- `http://localhost:5000/api/health` shows `integrations.supabase: true` when the keys are set.
- Register at `http://localhost:5173/register`. You must get a verification email.
- Open the link. You should land on `/auth/callback`, then `/dashboard`.
- Edit your profile, upload a picture, change privacy to Private.
- Log out. Open `/profile` directly. You must be sent to `/login`.
- Ask for a password reset from `/forgot-password` and complete it.
- Discover People: filter by country and interests, open another member's profile.
- Create a community with `APPROVAL` policy. A second account requests to join; the owner approves
  it in the organiser dashboard.

Without Supabase keys the API still starts, but auth, profiles and interests return
`503 SUPABASE_NOT_CONFIGURED`. That is expected, not a crash.

## Scripts

| Where    | Command             | What it does                     |
| -------- | ------------------- | -------------------------------- |
| root     | `npm run dev`       | Start API and client together    |
| root     | `npm run typecheck` | Type-check both packages         |
| root     | `npm run build`     | Build both packages              |
| root     | `npm test`          | Run backend and frontend tests   |
| backend  | `npm test`          | Backend Vitest suite             |
| frontend | `npm test`          | Frontend validation tests        |
| frontend | `npm run build`     | Type-check and build to `dist/`  |

## Environment variables

Frontend (`frontend/.env`, public values only):

| Name                     | Meaning                              |
| ------------------------ | ------------------------------------ |
| `VITE_API_URL`           | Base URL of the API                  |
| `VITE_SUPABASE_URL`      | Supabase project URL                 |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable (anon) key      |

Backend (`backend/.env`, secret values):

| Name                        | Meaning                                            |
| --------------------------- | -------------------------------------------------- |
| `PORT`                      | API port (default 5000)                            |
| `NODE_ENV`                  | `development` or `production`                      |
| `FRONTEND_URL`              | Allowed CORS origin                                |
| `SUPABASE_URL`              | Supabase project URL                               |
| `SUPABASE_ANON_KEY`         | Publishable key, used to verify tokens             |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only secret for trusted jobs and attachment signature checks; never in the browser |
| `RESEND_API_KEY`            | Server-only Resend key (Phase 7)                   |

Supabase renamed these keys: the anon key is now the "publishable" key (`sb_publishable_...`) and
the service role key is the "secret" key (`sb_secret_...`). The frontend accepts either
`VITE_SUPABASE_ANON_KEY` or `VITE_SUPABASE_PUBLISHABLE_KEY`. Never use a secret key in a `VITE_*`
variable.

## GitHub Pages deployment

The GitHub Pages workflow builds only the frontend. The Express backend is a separate Node.js
service and must be hosted on a Node-capable host (for example Render, Railway or Fly.io). GitHub
Pages cannot run the backend.

Add these repository variables in GitHub: **Settings -> Secrets and variables -> Actions -> New
repository variable**. The Supabase URL and publishable/anon key are public browser configuration;
never put a service-role/secret key in a `VITE_*` variable:

| Variable | Value |
| ------ | ----- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Public publishable/anon key (or set `VITE_SUPABASE_PUBLISHABLE_KEY` instead) |
| `VITE_API_URL` | Public backend URL ending in `/api`, for example `https://your-api.example.com/api` |

The workflow injects these secrets into the build, runs the frontend tests, and stops the
deployment if any required value is missing or if `VITE_API_URL` points to localhost. The frontend
build also validates the same values in `frontend/vite.config.ts`.

The hosted backend must have its own environment: `NODE_ENV=production`, `SUPABASE_URL`,
`SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `FRONTEND_URL` set to the GitHub Pages
origin (`https://<owner>.github.io`, with no path). For email links also set `APP_BASE_URL` to
`https://<owner>.github.io/DIASPORA-KE/`.

In Supabase: **Authentication -> URL Configuration** must allow the deployed callback and reset
URLs:

- Site URL: `https://<owner>.github.io/DIASPORA-KE/`
- Redirect URLs: `https://<owner>.github.io/DIASPORA-KE/auth/callback` and
  `https://<owner>.github.io/DIASPORA-KE/reset-password`

Full deployment checklist: `docs/deployment/BACKEND_CONNECTIVITY_REPORT.md`.

## API

Base path `/api`. Every response uses `{ success, message, data }`, or
`{ success: false, message, code, details? }` on error.

| Method | Path                            | Auth          | Purpose                        |
| ------ | ------------------------------- | ------------- | ------------------------------ |
| GET    | `/health`                       | none          | API status and integrations    |
| GET    | `/auth/me`                      | Bearer        | User, role, profile summary    |
| GET    | `/auth/status`                  | Bearer        | Authentication flags           |
| POST   | `/auth/resend-verification`     | none          | Resend the confirmation email (3 per 15 minutes per address) |
| GET    | `/profiles/me`                  | Bearer        | Own profile with avatar URL    |
| PATCH  | `/profiles/me`                  | Bearer + verified | Update own profile         |
| PATCH  | `/profiles/me/privacy`          | Bearer + verified | Visibility and discoverability |
| PUT    | `/profiles/me/avatar`           | Bearer + verified | Store an uploaded image path |
| DELETE | `/profiles/me/avatar`           | Bearer + verified | Remove the picture         |
| GET    | `/profiles/:id`                 | Bearer        | Another profile, if visible   |
| GET    | `/interests`                    | none          | Interest reference list        |
| GET    | `/discovery/people`             | Bearer        | Search discoverable members    |
| GET    | `/discovery/people/:id`         | Bearer        | Accessible public profile      |
| GET    | `/discovery/countries`          | Bearer        | Country filter values          |
| GET    | `/discovery/cities`             | Bearer        | City filter values             |
| GET    | `/discovery/interests`          | Bearer        | Interest catalogue             |
| GET    | `/communities`                  | Bearer        | Browse public communities      |
| POST   | `/communities`                  | Bearer + verified | Create a community         |
| GET    | `/communities/me`               | Bearer        | The caller's communities       |
| GET    | `/communities/categories`       | Bearer        | Category catalogue             |
| GET    | `/communities/:id`              | Bearer        | Community details              |
| PATCH  | `/communities/:id`              | Bearer + verified | Update details             |
| GET    | `/communities/:id/members`      | Bearer        | Member list                    |
| GET    | `/communities/:id/requests`     | Bearer        | Pending requests (managers)    |
| POST   | `/communities/:id/join`         | Bearer + verified | Join or request            |
| DELETE | `/communities/:id/request`      | Bearer + verified | Cancel own request         |
| POST   | `/communities/:id/leave`        | Bearer + verified | Leave community            |
| PATCH  | `/communities/:id/requests/:membershipId` | Bearer + verified | Approve or reject |
| PATCH  | `/communities/:id/members/:membershipId/role` | Bearer + verified | Change role  |
| DELETE | `/communities/:id/members/:membershipId` | Bearer + verified | Remove member    |
| POST   | `/communities/:id/transfer-ownership` | Bearer + verified | Transfer owner  |
| PUT    | `/communities/:id/image`        | Bearer + verified | Store an image path        |
| DELETE | `/communities/:id/image`        | Bearer + verified | Remove an image            |

Full reference: `docs/api/DISCOVERY_API.md` and `docs/api/COMMUNITY_API.md`.

## Client routes

| Route              | Access         |
| ------------------ | -------------- |
| `/`                | Public         |
| `/login`, `/register` | Signed-out only |
| `/forgot-password`, `/reset-password`, `/verify-email`, `/auth/callback` | Public |
| `/terms`, `/privacy` | Public |
| `/dashboard`, `/profile` | Signed in |
| `/discover`, `/people/:id` | Signed in |
| `/communities`, `/communities/me`, `/communities/:id` | Signed in |
| `/profile/edit`, `/settings` | Signed in and verified |
| `/communities/new`, `/communities/:id/edit`, `/communities/:id/manage` | Signed in and verified |

Signed-in pages share `DashboardLayout` and its top-left navigation drawer. It uses the existing profile and
authentication state, and filters administrative links by server-resolved permissions; route guards and the
backend remain the authorization boundary. The drawer only links to destinations implemented in the app.

## Progress and verification

The app code and migrations cover the feature areas listed above. The dated project log in
`DEVELOPMENT_PROGRESS.md` records migrations `0001`–`0029` applied to the named project and
`0030` onward pending at its last update. That log also records remaining live RLS, email,
responsive-browser, and acceptance checks. Reconfirm live state and update the log after running
those checks; a migration file in this repository does not mean it has been applied remotely.

Local checks:

```bash
npm run typecheck
npm run build
npm test
```

`npm test` runs both backend and frontend Vitest suites. Database SQL verification requires a
disposable Supabase/Postgres environment with the Supabase roles, auth schema, and Storage schema;
do not use the production project as a test database. Run the SQL checks in `database/tests/` and
the phase-specific verification docs after applying migrations to that disposable target.
