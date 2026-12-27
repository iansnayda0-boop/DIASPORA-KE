# Policies

The executable RLS and storage policies are kept in numbered migration files so that they run in
the right order with the tables:

- `../migrations/0006_rls_policies.sql` — `profiles`, `user_roles`, `interests`, `user_interests`
- `../migrations/0007_storage_profile_avatars.sql` — `profile-avatars` bucket and storage rules

This folder has no separate SQL on purpose. One copy of a policy is safer than two.

The plain-language explanation and the manual test procedure are in
`../documentation/SECURITY_POLICIES.md` and `../../docs/security/RLS_POLICIES.md`.
