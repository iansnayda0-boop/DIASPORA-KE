# Entity relationship diagram (Phase 3 scope)

```text
auth.users (Supabase Auth, one row per account)
   |  1
   |  (trigger: handle_new_user)
   +--> 1  profiles        (user_id unique)
   +--> 1  user_roles      (user_id primary key)
   +--> *  user_interests  (user_id, interest_id)
                 |
                 | *
                 v 1
              interests   (reference list)
```

```mermaid
erDiagram
  auth_users ||--|| profiles : "has one"
  auth_users ||--|| user_roles : "has one"
  auth_users ||--o{ user_interests : "chooses"
  interests ||--o{ user_interests : "chosen by"
```

Relationships:

- `profiles.user_id` → `auth.users.id`, `on delete cascade`. A deleted account removes its profile.
- `user_roles.user_id` → `auth.users.id`, `on delete cascade`.
- `user_interests.user_id` → `auth.users.id`, `user_interests.interest_id` → `interests.id`.
- No table stores passwords or sessions. Supabase Auth owns both.

## Phase 4 additions

```mermaid
erDiagram
  auth_users ||--|| profiles : "has one"
  auth_users ||--o{ community_memberships : "joins"
  communities ||--o{ community_memberships : "has members"
  community_categories ||--o{ communities : "labels"
  auth_users ||--o{ communities : "created (nullable)"
```

- `communities.category` → `community_categories.slug`, `on delete restrict`.
- `communities.created_by` → `auth.users.id`, `on delete set null`.
- `community_memberships.community_id` → `communities.id`, `on delete cascade`.
- `community_memberships.user_id` → `auth.users.id`, `on delete cascade`, unique together with
  `community_id`.
- `community_memberships.approved_by` → `auth.users.id`, `on delete set null`.

Diagram detail: `database/documentation/COMMUNITY_RELATIONSHIPS.md`.

Not in this diagram yet (later phases): events, rsvps, connections, conversations, messages,
blocks, reports, notifications.
