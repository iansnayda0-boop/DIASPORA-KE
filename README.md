# Diaspora KE

A community platform for Kenyans living abroad. Members set their current country and city, pick
interests, then find people, communities and events near them.

- Institution: Tom Mboya University
- Team: Group 1 – The Originals
- Current status: **Phase 4 code is complete and compiles. It cannot be tested until the
  migrations 0001–0012 are applied and a secret key or database password is available.** No
  database code has run yet; see `docs/testing/PHASE_4_TEST_REPORT.md`.

## Stack

| Layer    | Tools                                                                  |
| -------- | ---------------------------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, React Router, React Hook Form, Zod, Lucide  |
| Backend  | Node.js, Express 4, TypeScript, Zod, REST                              |
| Database | Supabase PostgreSQL with Row-Level Security                            |
| Auth     | Supabase Auth (email and password, email verification, password reset)  |
| Storage  | Supabase Storage, private `profile-avatars` bucket                     |
| Email    | Supabase Auth emails now; Resend from Phase 7                          |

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
│       ├── components/      common UI, feedback, navigation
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
│   ├── migrations/          0001 to 0012 (run in order)
│   ├── seeds/               interests, community categories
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

### 2. Create the Supabase project (manual, required)

1. Create a project at supabase.com and wait for it to finish starting.
2. SQL Editor: run `database/migrations/0001` to `0012` **in order**, then
   `database/seeds/0001_interests.sql` and `database/seeds/0002_community_categories.sql`.
3. Authentication → URL Configuration:
   - Site URL: `http://localhost:5173`
   - Redirect URLs: `http://localhost:5173/auth/callback` and
     `http://localhost:5173/reset-password`
4. Authentication → Providers → Email: keep **Confirm email** on. Set the minimum password length
   to 8.
5. Authentication → Email Templates: keep `{{ .ConfirmationURL }}` in the confirmation and reset
   emails. Make both mention Diaspora KE.
6. Project Settings → API: copy the project URL, the publishable (anon) key and the secret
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
| root     | `npm test`          | Run backend tests                |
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
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key. Bypasses RLS. Never in the browser      |
| `RESEND_API_KEY`            | Server-only Resend key (Phase 7)                   |

Supabase renamed these keys: the anon key is now the "publishable" key (`sb_publishable_...`) and
the service role key is the "secret" key (`sb_secret_...`). The variable names above did not change.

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

## Progress

- [x] Phase 1 – Foundation: API, client, first connection, docs
- [ ] Phase 2 – Database foundation: only the Phase 3 tables exist; the rest is pending
- [ ] Phase 3 – Authentication and profiles: code complete, live verification pending
- [ ] Phase 4 – Discovery and communities: code complete and checked; live database tests pending
- [ ] Phase 5 – Events and connections
- [ ] Phase 6 – Messaging and safety
- [ ] Phase 7 – Notifications and integration
- [ ] Phase 8 – Final testing and release

Open work and blockers: `DEVELOPMENT_PROGRESS.md`.
