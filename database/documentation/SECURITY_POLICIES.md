# Database security policies

The executable SQL lives in `database/migrations/0006_rls_policies.sql` and
`0007_storage_profile_avatars.sql`. This page explains what each policy does and why.

## Row Level Security is on

`profiles`, `user_roles`, `interests` and `user_interests` all have `enable row level security`.
Without a matching policy, a request sees nothing. That is the default: deny.

## profiles

| Policy | Who | Rule |
| --- | --- | --- |
| read own | signed in | `auth.uid() = user_id` |
| read public | anyone, signed in | `profile_visibility = 'PUBLIC'` |
| read members only | signed in | `profile_visibility = 'MEMBERS'` |
| update own | signed in | `auth.uid() = user_id` on read and on the new row |
| insert own | signed in | `auth.uid() = user_id` (recovery only; `user_id` is unique) |
| delete | nobody | No policy. Delete the auth user; the profile cascades. |

Consequences:

- A private profile of another member is invisible. The API returns 404, not 403, so it does not
  confirm that the profile exists.
- A member cannot move a profile to another user: the update `with check` compares the new row.
- There is no column-level policy. The API returns only the permitted fields, and it never returns
  `avatar_path`, `id` or another member's email.

## user_roles

Only `select own` exists. There is no insert, update or delete policy for any client role. A user
cannot grant themselves `ADMINISTRATOR`, and the API has no endpoint that writes a role.

## interests / user_interests

`interests` is readable by everyone (reference data). `user_interests` is readable by the owner,
and by a signed-in member when the profile is `PUBLIC` or `MEMBERS`. Writes are limited to the
owner's own `user_id`.

## storage.objects (bucket `profile-avatars`)

The bucket is private, limited to 5 MB, and accepts only `image/jpeg`, `image/png` and
`image/webp`. Objects must live under `<user-id>/<file>`.

| Operation | Rule |
| --- | --- |
| select own | first folder name equals `auth.uid()` |
| select visible profiles | first folder is a profile with `PUBLIC` or `MEMBERS` visibility |
| insert | first folder name equals `auth.uid()` |
| update | same rule on the old and the new row |
| delete | first folder name equals `auth.uid()` |

Because the folder is derived from the token, changing the file name or path in a request cannot
move an object into another member's folder.

## Phase 4: communities, memberships and community images

Executable SQL: `database/migrations/0010_community_rls.sql` and `0011_community_storage.sql`. The
reasoning, test procedure and future blocking condition are in
`docs/database/PHASE_4_RLS_POLICIES.md`.

Short version:

- `communities`: `SELECT` for signed-in members; `UPDATE` only for an owner or organiser, and only
  on ten named columns. No insert and no delete grant: creation goes through
  `create_community()`.
- `community_memberships`: `SELECT` own row only. No insert, update or delete grant. Every state
  change goes through a function that checks the caller.
- `community_categories`: readable by everyone.
- Storage `community-avatars` and `community-covers`: read follows the community (public: any
  signed-in member; private: members); write and delete need `can_manage_community_folder()`.

## What RLS does not do

- It does not check `email_confirmed_at`. The API checks that separately.
- It does not hide individual columns; the API selects the fields it returns.
- It does not stop the service role key. That key bypasses RLS, so it stays on the server.
- It does not enforce "one owner per community". The membership state machine does.
