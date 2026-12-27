# Triggers

Triggers live in `../migrations/0005_profile_triggers.sql`:

- `on_auth_user_created` on `auth.users` after insert → `public.handle_new_user()`
- `profiles_set_updated_at` on `public.profiles` before update → `public.set_updated_at()`

They are kept next to the tables they depend on, so `profiles` and the trigger that fills it are
created in the same numbered sequence.
