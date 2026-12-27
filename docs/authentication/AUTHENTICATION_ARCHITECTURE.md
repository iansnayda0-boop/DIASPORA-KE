# Authentication architecture

## One identity provider

Supabase Auth is the only source of identity. It stores the password hash, sends the emails and
keeps the session. Diaspora KE has no password column, no custom token and no second login route.

```text
Browser (React)                  Express API                    Supabase
  |                                 |                              |
  | signUp / signIn (supabase-js) ----------------------------------> Auth server
  | <--------------------- session (access token + refresh token) --|
  |                                 |                              |
  | GET /api/profiles/me            |                              |
  | Authorization: Bearer <token> ->|                              |
  |                                 | auth.getUser(token) -------->| verifies signature,
  |                                 | <----------- user -----------| expiry and user
  |                                 | read role + profile -------->| Postgres (RLS applies)
  | <---- JSON envelope ------------|                              |
```

## Where each piece lives

| Concern | File |
| --- | --- |
| Browser client, session storage | `frontend/src/services/supabase.ts` |
| Sign up, log in, log out, reset, resend | `frontend/src/features/auth/services/authService.ts` |
| Auth state for the whole app | `frontend/src/context/AuthContext.tsx` |
| Route guards | `frontend/src/routes/ProtectedRoute.tsx`, `PublicRoute.tsx` |
| Token check | `backend/src/middleware/authenticate.ts` |
| Role check | `backend/src/middleware/authorize.ts` |
| Supabase clients | `backend/src/config/supabase.ts` |

## Token verification

`authenticate()` reads the `Authorization: Bearer <token>` header and rejects a missing, malformed
or non-JWT value. It then calls `supabase.auth.getUser(token)`. That call asks the Supabase Auth
server to verify the token signature, the expiry and the user. The API does not decode the JWT
itself and does not read a user id from the body or query string.

The verified user id, email, email-verification flag and access token go onto `req.auth`. Routes
use `req.auth.id` as the owner of any write.

## Sessions

- `supabase-js` stores the session in the browser and refreshes the access token on its own
  (`persistSession`, `autoRefreshToken`). The login page has no "remember me" switch, because the
  switch would change nothing.
- `AuthContext` restores the session once at start-up, then listens to `onAuthStateChange` for
  sign-in, sign-out and token refresh. A refresh does not cause another profile request: the
  context reloads only when the user id changes.
- On logout the context clears the session, the auth summary and the cached profile, so no page
  keeps showing the previous member's data.

## Roles

Roles are `VISITOR`, `DIASPORA_MEMBER`, `COMMUNITY_ORGANISER`, `MODERATOR`, `ADMINISTRATOR`.
`VISITOR` is a signed-out person; the other four are stored in `user_roles`. The API reads the role
through the user's own token, never from a request field. `authorize(...)` and
`authorizeAtLeast(...)` deny by default, including when the role cannot be loaded.

## What the guard does and does not do

`ProtectedRoute` redirects a signed-out visitor and remembers the page they wanted. It is a
usability feature. It is not the security boundary: every protected endpoint verifies the token
again, and RLS protects the rows even if someone calls PostgREST directly with the public key.
