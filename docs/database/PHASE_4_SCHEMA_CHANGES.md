# Phase 4 schema changes

Phase 2 was never built, so these tables do not extend an existing community schema — they create
it. Nothing from Phase 3 is dropped or renamed.

## Migration order

| File | Contents |
| --- | --- |
| `0008_community_schema.sql` | Enums, `community_categories`, `communities`, `community_memberships`, constraints, indexes |
| `0009_community_functions.sql` | `slugify`, role helpers, member-count trigger, workflow functions |
| `0010_community_rls.sql` | Grants and RLS policies |
| `0011_community_storage.sql` | `community-avatars`, `community-covers`, storage policies |
| `0012_discovery_functions.sql` | Country/city lookups, member list, counts, public memberships |
| `seeds/0002_community_categories.sql` | The ten approved categories |

Run them in order, after `0001`–`0007` and `seeds/0001_interests.sql`.

## Types

| Type | Values |
| --- | --- |
| `community_visibility` | `PUBLIC`, `PRIVATE` |
| `community_join_policy` | `OPEN`, `APPROVAL` |
| `membership_role` | `OWNER`, `ORGANISER`, `MEMBER` |
| `membership_status` | `PENDING`, `APPROVED`, `REJECTED`, `REMOVED`, `LEFT` |

## `community_categories`

`slug` (primary key), `name`, `sort_order`. A community can only reference a row here, so an
invented category fails in the database.

## `communities`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | `gen_random_uuid()` |
| `name` | text | 3 to 80 characters, unique when compared in lower case |
| `slug` | text | 2 to 80 characters, unique, pattern `^[a-z0-9-]{2,80}$` |
| `description` | text | 10 to 2000 characters |
| `country`, `city` | text | 2 to 60 and 2 to 80 characters |
| `category` | text | Foreign key to `community_categories.slug`, `on delete restrict` |
| `visibility` | `community_visibility` | Default `PUBLIC` |
| `join_policy` | `community_join_policy` | Default `OPEN` |
| `avatar_path`, `cover_path` | text | Must start with `<id>/` |
| `created_by` | uuid | `auth.users`, `on delete set null` |
| `member_count` | integer | Derived by trigger, `>= 0` |
| `created_at`, `updated_at` | timestamptz | |

`updated_at` has no trigger: the member-count update must not look like an edit. The API sets it on
a real update, and clients may only write it through the column grant.

## `community_memberships`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `community_id` | uuid | `on delete cascade` |
| `user_id` | uuid | `auth.users`, `on delete cascade` |
| `role` | `membership_role` | Default `MEMBER` |
| `status` | `membership_status` | Default `PENDING` |
| `requested_at`, `approved_at`, `approved_by`, `joined_at` | | Approval trail |
| `created_at`, `updated_at` | | |

Constraints:

- `unique (community_id, user_id)` — one row per member per community.
- `check ((status = 'APPROVED' and joined_at is not null) or status <> 'APPROVED')` — an approved
  membership always has a join date.

There is no database constraint that enforces "exactly one owner per community". The state machine
enforces it: only `create_community` and `transfer_community_ownership` write the `OWNER` role, and
`leave_community` refuses an owner.

## Indexes

`communities`: `country`, `city`, `category`, `visibility`, `created_at desc`,
`member_count desc`, `created_by`, unique `lower(name)`, unique `slug`.

`community_memberships`: `(community_id, status)`, `(user_id, status)`, and
`(community_id, role) where status = 'APPROVED'`.

Discovery reuses `profiles_discovery_idx` from migration 0002
(`country_of_residence, city_of_residence` where discoverable and not private) and the indexes on
`user_interests`.

## Search technique

`ILIKE '%term%'` against the indexed profile columns. The dataset is small, the columns are short
and the query is paginated. A `pg_trgm` GIN index is the next step when a scan becomes slow; it is
not added yet, because an unused index costs write time.

Interest filtering reads `user_interests` first (bounded at 1000 rows). For a large deployment,
replace it with one SQL query:

```sql
select p.*
from profiles p
where p.discoverable
  and exists (
    select 1 from user_interests ui
    where ui.user_id = p.user_id
      and ui.interest_id = any($1)
  );
```

## Functions

| Function | Rights | Purpose |
| --- | --- | --- |
| `slugify(text)` | invoker | Safe URL slug |
| `community_role(uuid)` | definer | Caller's approved role |
| `is_community_member(uuid)` | definer | True for an approved member |
| `can_manage_community(uuid)` | definer | True for owner or organiser |
| `can_manage_community_folder(text)` | definer | Storage write check |
| `can_view_community_folder(text)` | definer | Storage read check |
| `refresh_community_member_count(uuid)` | definer | Recalculate the counter |
| `sync_community_member_count()` | definer | Trigger |
| `touch_updated_at()` | invoker | Trigger |
| `create_community(...)` | definer | Community + owner in one transaction |
| `join_community(uuid)` | definer | Join or request |
| `review_membership(uuid, uuid, status)` | definer | Approve or reject |
| `set_member_role(uuid, uuid, role)` | definer | Owner only |
| `remove_community_member(uuid, uuid)` | definer | Manager rules |
| `leave_community(uuid)` | definer | Owner is refused |
| `cancel_membership_request(uuid)` | definer | Deletes the caller's pending row |
| `transfer_community_ownership(uuid, uuid)` | definer | Owner only |
| `list_profile_countries()` / `list_profile_cities(text)` | invoker | Discovery filters |
| `list_community_countries()` / `list_community_cities(text)` | invoker | Community filters |
| `list_community_members(uuid, status, text, int, int)` | definer | Member list with names |
| `community_membership_counts(uuid)` | definer | Dashboard numbers |
| `list_public_community_memberships(uuid)` | definer | Public profile communities |

Every `security definer` function sets `search_path = public` and checks the caller itself. Execute
is granted to `authenticated` only, except the trigger helpers.

## Storage

| Bucket | Public | Size limit | Types |
| --- | --- | --- | --- |
| `community-avatars` | no | 4 MB | JPEG, PNG, WebP |
| `community-covers` | no | 8 MB | JPEG, PNG, WebP |

Objects live under `<community-id>/<file>`. Read follows the community (public: any signed-in
member; private: members). Write and delete need `can_manage_community_folder(folder)`.

## Deleting data

- Deleting a community cascades to its memberships.
- Deleting a user cascades to their memberships and sets `communities.created_by` to null, so a
  community survives. Reconciling a community with no owner is an admin task, not a Phase 4
  feature.
