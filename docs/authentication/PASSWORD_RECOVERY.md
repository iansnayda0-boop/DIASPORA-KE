# Password recovery

## Request a link

`/forgot-password` → `supabase.auth.resetPasswordForEmail(email, { redirectTo: <origin>/reset-password })`.

- The email is validated in the browser before the call.
- The page always shows the same message: "If that address belongs to an account, a reset link is
  on its way." It never says whether the account exists.
- A provider error is shown as a generic failure, without internal details.

## Email template

Supabase Dashboard → Authentication → Email Templates → **Reset Password**. Keep
`{{ .ConfirmationURL }}` in the link. The text should name Diaspora KE, say that a reset was
requested, and tell the recipient to ignore the email if they did not ask for it. The link is
valid for one use and expires, as configured in the project.

## Set a new password

`/reset-password`:

1. Checks for an existing session, then exchanges the one-time `code` from the link. If neither
   works, it shows "This reset link is not valid" with a link to request a new one. It does not
   show the form, because the form would fail.
2. Shows two password fields with a toggle, a live strength check and the policy list.
3. Calls `supabase.auth.updateUser({ password })`.
4. Signs the recovery session out and sends the member to `/login` with a success message. This
   forces a fresh login with the new password.

## Errors handled

| Case | Behaviour |
| --- | --- |
| Expired or already used link | "This reset link is not valid" + new link button |
| Password too weak | Field error from the Zod schema |
| Passwords do not match | Field error on the confirm field |
| Network or provider failure | Generic message, form stays usable |

## Notes

- The new password must pass the browser policy (8 to 72 characters, one letter, one number).
- Set the project minimum length to 8 in Authentication → Providers → Email → Password settings so
  the rule is also enforced when the API is bypassed.
- No password is logged, and the API never receives one.
