# Functions

Two database functions exist, both created in `../migrations/0005_profile_triggers.sql`:

- `public.handle_new_user()` — security definer, creates the profile and the default role.
  Execute permission is revoked from `public`, `anon` and `authenticated`, so it runs only as a
  trigger.
- `public.set_updated_at()` — keeps `profiles.updated_at` current.

No other database functions are used. Business logic stays in the Express modules.
