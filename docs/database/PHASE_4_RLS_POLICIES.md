# Phase 4 RLS policies

RLS is enabled on `communities`, `community_memberships` and `community_categories`. It is never
disabled. The API uses the signed-in user's token, so these policies are the real boundary.

## Table privileges

| Table | anon | authenticated |
| --- | --- | --- |
| `communities` | none | `SELECT`; `UPDATE` on the ten editable columns only |
| `community_memberships` | none | `SELECT` only |
| `community_categories` | `SELECT` | `SELECT` |

No client has `INSERT`, `DELETE`, or `UPDATE` on `member_count`, `created_by`, `slug` or `id`.

## Policies

| Policy | Table | Command | Rule |
| --- | --- | --- | --- |
| `communities: read signed in` | communities | SELECT | `true`, for authenticated |
| `communities: update by managers` | communities | UPDATE | `can_manage_community(id)` for both `USING` and `WITH CHECK` |
| `memberships: read own` | community_memberships | SELECT | `auth.uid() = user_id` |
| `community_categories: readable` | community_categories | SELECT | `true` |

There is deliberately no insert, update or delete policy on memberships and no insert policy on
communities: creation and every state change go through the functions in `0009`.

## Why the helpers are `security definer`

`community_role`, `is_community_member` and `can_manage_community` read the memberships table. If a
policy on that table called a plain function, the read inside the function would fire the same
policy and recurse. `security definer` breaks the cycle. Each helper only answers a question about
the caller, so it reveals nothing about another user.

## Storage policies

| Policy | Bucket | Command | Rule |
| --- | --- | --- | --- |
| `community images: read visible` | both | SELECT | `can_view_community_folder((storage.foldername(name))[1])` |
| `community images: insert by managers` | both | INSERT | `can_manage_community_folder(...)` |
| `community images: update by managers` | both | UPDATE | same |
| `community images: delete by managers` | both | DELETE | same |

The folder name is cast to uuid only after a regex check, so a malformed path returns false instead
of raising.

## Test procedure (needs a real project)

`database/tests/phase4_rls_test.sql` runs the checks below against two fake accounts. It makes
both accounts, runs the checks as each one, then deletes the accounts and the communities it made.
Run it once in the Supabase SQL editor after the migrations. The last grid shows PASS or FAIL for
each check. The manual procedure below is the same set of checks, written out step by step.

Two accounts are enough: **A** (owner) and **B** (other member).

1. Apply migrations 0001–0012 and both seeds.
2. Register A and B, confirm both emails.
3. As A, create a private community with `APPROVAL` policy. Note its id.
4. In the SQL editor, read the membership rows to confirm A is `OWNER`, `APPROVED`.

Then, signed in as **B** with the publishable key (for example in the browser console on the app
origin):

| Check | Expected |
| --- | --- |
| `select * from communities where id = '<id>'` | the row is readable (unlisted, not unreadable) |
| `select * from community_memberships where community_id = '<id>'` | only B's own rows (none) |
| `update communities set description = 'x' where id = '<id>'` | 0 rows changed |
| `update communities set member_count = 999 where id = '<id>'` | error: column not granted |
| `insert into community_memberships ...` | error: no policy / no grant |
| `rpc('review_membership', {...})` on B's own request | `FORBIDDEN` / `CANNOT_REVIEW_OWN` |
| `rpc('transfer_community_ownership', ...)` | `FORBIDDEN` |
| storage upload to `<id>/test.png` in `community-covers` | denied |

As **A**:

| Check | Expected |
| --- | --- |
| `rpc('review_membership', ...)` after B requests | `APPROVED`, `member_count` becomes 2 |
| approve twice | `ALREADY_REVIEWED` |
| `rpc('leave_community', ...)` as owner | `OWNER_MUST_TRANSFER` |
| request B to join a public community with `OPEN` | B gets `APPROVED` immediately |
| `rpc('remove_community_member', ...)` for the owner | `CANNOT_REMOVE_OWNER` |
| upload a cover to `<id>/cover.png` | allowed; B can read it only if a member |

Record the result in `docs/testing/PHASE_4_TEST_REPORT.md`. These checks cannot run until the
migrations are applied and the two accounts exist.

## Future: blocking

When blocking exists, add to the profile read policies and to `searchPeople`:

```sql
and not exists (
  select 1 from public.blocks b
  where (b.blocker_id = auth.uid() and b.blocked_id = profiles.user_id)
     or (b.blocker_id = profiles.user_id and b.blocked_id = auth.uid())
)
```

The discovery query already excludes the viewer, so the place for the extra condition is the
repository query and the shared helper, not the React page.
