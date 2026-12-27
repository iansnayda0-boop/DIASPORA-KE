# Profile privacy

## Settings a member controls

| Setting | Values | Default |
| --- | --- | --- |
| Profile visibility | `PUBLIC`, `MEMBERS`, `PRIVATE` | `MEMBERS` |
| Discoverable | on or off | on |

- **Public**: anyone, signed in or not, may read the profile row.
- **Members only**: only a signed-in member may read it.
- **Private**: only the owner may read it. Other members get 404. A private profile never appears
  in discovery, and the app turns the discovery switch off.
- **Discoverable**: a flag for Phase 4 discovery queries. Setting it off keeps the profile out of
  those results while the profile stays readable by the chosen audience.

## Where the rules are enforced

1. **Database (authoritative).** RLS policies in `0006_rls_policies.sql`. A direct PostgREST call
   with the public key gets the same filter.
2. **API.** `GET /api/profiles/:id` reads with the caller's token, so RLS filters the row. A row
   the caller may not read returns 404, which does not confirm that the profile exists.
3. **Interface.** Badges and help text explain the current setting. Hiding a field in React is
   never the only control.

## What is not exposed

- `avatar_path`, internal `id` and `user_id` are not returned in the public view.
- Email addresses are never part of a profile response.
- Street addresses, exact coordinates and immigration status are never collected.

## Field-level privacy: not implemented

The brief lists per-field visibility (hide bio, city, occupation) "where the database and product
requirements support it". It is **not implemented**, and this is deliberate:

- Row Level Security filters rows, not columns. Per-field visibility would need either separate
  tables per sensitivity level or a view with column checks.
- Phase 3's acceptance criteria ask for "supported privacy settings", so the app ships the two
  settings that are fully enforceable (visibility and discoverability) and states the limit here.

If field-level privacy is needed before Phase 4, the design should be a `profile_field_visibility`
table read by a security-definer function that builds the public view. Do not add a React-only
toggle.

## Avatar URLs

The `profile-avatars` bucket is private. The API returns a signed URL that expires after one hour.
A link copied from the page stops working, which also stops a private profile's picture from being
shared by URL.
