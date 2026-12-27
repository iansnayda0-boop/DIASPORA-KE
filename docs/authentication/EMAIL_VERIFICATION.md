# Email verification

## Site and redirect configuration (Supabase Dashboard)

1. Authentication → URL Configuration.
2. Set **Site URL** to `http://localhost:5173` for development. Use the real origin in production.
3. Add these **Redirect URLs**:
   - `http://localhost:5173/auth/callback`
   - `http://localhost:5173/reset-password`
4. Authentication → Providers → Email: keep **Confirm email** on.

The app code cannot change these settings. They must be set in the dashboard, or the links will go
to the wrong place.

## Pages

| Route | Purpose |
| --- | --- |
| `/verify-email` | Tells the member to open the inbox link. Offers a resend. |
| `/auth/callback` | Receives the confirmation link, exchanges the code, shows success or a clear error. |

## What happens on the link

`/auth/callback` reads `error_description` from the query string or hash (expired or cancelled
link). Otherwise it checks for an existing session, then exchanges the `code` parameter once. If no
session appears, it shows "not valid or expired" with two buttons: log in, or reset the password.
It never shows "verified" unless a session really exists.

## Resending

`POST /api/auth/resend-verification` validates the email and calls `supabase.auth.resend`. The
response is identical for a known and an unknown address, so the endpoint cannot be used to check
who has an account. Supabase rate-limits the call; a 429 becomes "Please wait a minute".

## Unverified members

- Login fails at Supabase with "Email not confirmed", which the app turns into "Verify your email
  address first".
- `requireVerifiedEmail()` on the API also rejects writes with `403 EMAIL_NOT_VERIFIED`, in case a
  session exists without a confirmed address.
- `ProtectedRoute requireVerified` sends such a member to `/verify-email`.

## Security note

Verification proves control of an email address. It does not prove nationality, identity or
trustworthiness. The interface says so on the verification page and on the home page.
