# Phase 6 — Environment configuration

## 1. Current variables

Backend (`backend/.env`, never committed):

| Variable | Purpose |
| --- | --- |
| `PORT` | API port |
| `NODE_ENV` | `development` or `production` |
| `SUPABASE_URL` | project URL |
| `SUPABASE_ANON_KEY` | public publishable key used with user tokens |
| `SUPABASE_SERVICE_ROLE_KEY` | server-only storage inspection for attachment content validation and other trusted jobs |
| `FRONTEND_URL` | CORS origin |

Frontend (`frontend/.env`):

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | API base URL |
| `VITE_SUPABASE_URL` | project URL |
| `VITE_SUPABASE_ANON_KEY` | public publishable key |

## 2. Phase 6 needs no new variable

Phase 6 uses the existing Supabase configuration. Messaging uses functions and
RLS; no separate Realtime key is needed. The variable names above must match
the backend and frontend `.env.example` files, even though Supabase calls these
public keys publishable keys in the dashboard.

If email is added later, set `RESEND_API_KEY` and `EMAIL_FROM` on the backend
only. Never prefix them with `VITE_`, because that would expose them to the
browser.

## 3. Rules

- `SUPABASE_SERVICE_ROLE_KEY` stays on the server and is never exposed to the
  browser. Message attachment sends use it to inspect uploaded bytes before
  creating the database message record.
- No secret is written to source files or documentation.
- `.env` files are ignored by git. `.env.example` holds placeholders only.
- The client uses the publishable key and the signed-in user's token. RLS then
  applies to every read.

## 4. Verification

```bash
cd backend && npm run typecheck
cd frontend && npm run typecheck
cd backend && npm test
cd frontend && npm test
cd frontend && npm run build
```

The build reads the `VITE_*` variables at build time. A missing value produces a
running app with a broken API base, so set them before a production build.

## 5. CORS

`FRONTEND_URL` must match the deployed web origin exactly (scheme, host, port).
The API uses it for CORS. Phase 6 adds no new origin.
