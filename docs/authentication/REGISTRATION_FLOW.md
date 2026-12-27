# Registration flow

## Fields

Required: full name, email, password, confirm password, country of residence, city of residence,
Terms and Conditions agreement, Privacy Policy agreement.

Optional, added later on the profile page: username, occupation, short introduction, interests,
profile picture.

The form never asks for immigration status, a street address or a phone number.

## Steps

1. **Browser validation.** `registerSchema` (Zod) checks the email format, the password policy
   (8 to 72 characters, at least one letter and one number), that the two passwords match, that
   country and city are present, and that both agreements are ticked. The button shows a loading
   state and is disabled while the request runs.
2. **Supabase sign-up.** `supabase.auth.signUp` sends the email and password to Supabase Auth. The
   name and location go in `options.data`, which ends up in `auth.users.raw_user_meta_data`. The
   redirect for the email link is `http://localhost:5173/auth/callback` in development.
3. **Profile creation.** The database trigger `handle_new_user` inserts `profiles` (name, country,
   city) and `user_roles` (default `DIASPORA_MEMBER`) in the same transaction. A failure rolls the
   account back. There is no second code path that also creates profiles, so duplicates cannot
   appear.
4. **Email confirmation.** With "Confirm email" enabled, Supabase returns a user but no session.
   The app sends the member to `/verify-email` and shows the address, a spam-folder hint and a
   resend button. It does not claim the address is verified.
5. **After the link.** The confirmation link opens `/auth/callback`, which exchanges the one-time
   code for a session, shows a success message and moves to `/dashboard`.

If confirmation is switched off in the Supabase project, sign-up returns a session and the app
goes straight to the dashboard. This is a project setting, not app behaviour.

## Duplicate accounts

Supabase refuses a second account for the same email. With "Confirm email" on, Supabase also hides
an existing account behind a successful-looking response. The app handles both cases without
saying "this email is registered", because that would allow an attacker to test addresses.

## Password storage

The password goes only to Supabase Auth, which hashes it (bcrypt) and enforces its own policy. It
is never stored in application tables, logged, or returned in a response. The API rejects unknown
fields, so a client cannot post a password field to the profile endpoint.
