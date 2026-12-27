# Row Level Security policies

Full executable SQL: `database/migrations/0006_rls_policies.sql` and
`0007_storage_profile_avatars.sql`. Design notes: `database/documentation/SECURITY_POLICIES.md`.

## Summary

| Table | Read | Write |
| --- | --- | --- |
| `profiles` | own; `PUBLIC` to anyone; `MEMBERS` to signed-in members | update own, insert own (recovery). No delete. |
| `user_roles` | own row | no policy at all |
| `interests` | everyone | none from clients |
| `user_interests` | own; others when the profile is `PUBLIC` or `MEMBERS` | insert/delete own |
| `storage.objects` (avatars) | own; others when their profile is visible | insert/update/delete own folder |

## How to test the policies by hand

You need two real accounts in the Supabase project (A and B), because the point is that one
identity cannot touch the other's data.

1. Run all migrations and the seed.
2. Register A and B through the app, and confirm both emails.
3. In the SQL editor, read both `access_token` values from a login (`auth.signInWithPassword`
   through the JS client, or the browser dev tools).
4. Call PostgREST directly with A's token and the public anon key:

   ```bash
   curl -s "http://<project>.supabase.co/rest/v1/profiles?select=user_id,full_name" \
     -H "apikey: <anon key>" -H "Authorization: Bearer <A token>"
   ```

   Expected: A's row, plus any `PUBLIC` or `MEMBERS` rows. Never a `PRIVATE` row of another member.
5. Try to update B's row with A's token:

   ```bash
   curl -s -X PATCH "http://<project>.supabase.co/rest/v1/profiles?user_id=eq.<B id>" \
     -H "apikey: <anon key>" -H "Authorization: Bearer <A token>" \
     -H "Content-Type: application/json" -d '{"full_name":"Taken over"}'
   ```

   Expected: no rows changed (empty array, or a `42501` permission error). B's name stays the same.
6. Try to write a role:

   ```bash
   curl -s -X PATCH "http://<project>.supabase.co/rest/v1/user_roles?user_id=eq.<A id>" \
     -H "apikey: <anon key>" -H "Authorization: Bearer <A token>" \
     -H "Content-Type: application/json" -d '{"role":"ADMINISTRATOR"}'
   ```

   Expected: refused. A's role stays `DIASPORA_MEMBER`.
7. Storage: with A's token, upload to `B's-id/test.png`. Expected: refused by the storage policy.

Record the results in `docs/testing/PHASE_3_TEST_REPORT.md`. These steps have **not** been run yet:
the project has no Supabase credentials at the time of writing.

## Common mistakes to avoid

- Do not add `using (true)` to `profiles` "to make the list endpoint work".
- Do not turn off RLS to fix a 404. A 404 on another member's private profile is correct.
- Do not put the service role key in the browser to get around a policy.
- Do not add a recursive policy that reads `profiles` from inside a `profiles` policy; Postgres will
  error with "infinite recursion detected".
