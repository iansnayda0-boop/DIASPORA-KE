# Database schema (Phase 3 scope)

Phase 2 was not built before Phase 3 started. This folder therefore contains only the tables
Phase 3 needs. The remaining Phase 2 tables (communities, events, connections, messages, blocks,
reports, notifications) are still missing and belong to Phase 4 and later.

All migrations are numbered and must run in order, in the Supabase SQL editor or with the Supabase
CLI.

| File | What it creates |
| --- | --- |
| `0001_enums_and_extensions.sql` | `pgcrypto`, `profile_visibility`, `app_role` |
| `0002_profiles.sql` | `profiles` table, checks, unique username, discovery index |
| `0003_user_roles.sql` | `user_roles` table (one role per user) |
| `0004_interests.sql` | `interests`, `user_interests` |
| `0005_profile_triggers.sql` | `set_updated_at`, `handle_new_user`, triggers |
| `0006_rls_policies.sql` | grants and Row Level Security policies |
| `0007_storage_profile_avatars.sql` | private `profile-avatars` bucket and storage policies |
| `../seeds/0001_interests.sql` | 16 starter interests |

## profiles

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `user_id` | uuid | Unique, references `auth.users(id)`, cascade delete |
| `full_name` | text | 2 to 100 characters when set |
| `username` | text | Optional, lower case, `^[a-z0-9_]{3,30}$`, unique |
| `country_of_residence` | text | Country only, never a street address |
| `city_of_residence` | text | City only |
| `bio` | text | 500 characters maximum |
| `occupation` | text | 100 characters maximum |
| `avatar_path` | text | Must start with `<user_id>/` |
| `profile_visibility` | enum | `PUBLIC`, `MEMBERS`, `PRIVATE` |
| `discoverable` | boolean | Appears in discovery results |
| `created_at`, `updated_at` | timestamptz | `updated_at` set by trigger |

Nullable columns are deliberate: the sign-up trigger may not have all values, and a member can
complete the profile later. The frontend asks for name, country and city during registration.

## user_roles

`user_id` (primary key, references `auth.users`), `role` (`app_role`, default
`DIASPORA_MEMBER`), `granted_at`, `granted_by`.

Only the sign-up trigger and the service role can write here. There is no client write policy.

## interests and user_interests

`interests` is reference data (`slug`, `name`). `user_interests` links members to interests with a
composite primary key, so one member cannot add the same interest twice.

## Profile creation

A trigger on `auth.users` (`handle_new_user`) inserts the profile and the default role in the same
transaction as the account. If that insert fails, the account is not created, so there are no
half-made accounts and no duplicate profiles. `GET /api/profiles/me` repairs a missing profile
once, using the user id from the verified token.

## Phase 4 tables

Phase 2 was still not built, so Phase 4 creates the community tables itself. Full detail:
`docs/database/PHASE_4_SCHEMA_CHANGES.md`.

| File | What it creates |
| --- | --- |
| `0008_community_schema.sql` | `community_visibility`, `community_join_policy`, `membership_role`, `membership_status`; `community_categories`, `communities`, `community_memberships`; constraints; indexes |
| `0009_community_functions.sql` | role helpers, member-count trigger, eight workflow functions |
| `0010_community_rls.sql` | grants and RLS for the three tables |
| `0011_community_storage.sql` | `community-avatars` and `community-covers` buckets and policies |
| `0012_discovery_functions.sql` | country/city lookups, member list, counts, public memberships |
| `../seeds/0002_community_categories.sql` | ten approved categories |

### communities

`id`, `name` (unique when compared in lower case), `slug` (unique), `description`, `country`,
`city`, `category` (foreign key to the catalogue), `visibility`, `join_policy`, `avatar_path`,
`cover_path`, `created_by`, `member_count` (trigger-maintained), `created_at`, `updated_at`.

### community_memberships

`id`, `community_id`, `user_id`, `role`, `status`, `requested_at`, `approved_at`, `approved_by`,
`joined_at`, `created_at`, `updated_at`, with `unique (community_id, user_id)` and a check that an
approved row has a join date.
