# Community relationships

```text
auth.users
   │ 1
   │
   │ n                     n │                        │ 1
public.profiles ◄──────────────┘                        │
   │ user_id (unique)                                  │ created_by (nullable)
   │                                                   │
   │ n                            public.communities ◄─┘
   │                                   │ 1
   │                                   │
   │                                   │ n
   └──────────► public.community_memberships ◄──────────┘
                  (community_id, user_id) unique
                  role    : OWNER | ORGANISER | MEMBER
                  status  : PENDING | APPROVED | REJECTED | REMOVED | LEFT
                  approved_by → auth.users (nullable)

public.communities.category → public.community_categories.slug
```

## Cardinality

| Relationship | Type | Rule |
| --- | --- | --- |
| user → community memberships | 1 to n | A user joins many communities |
| community → memberships | 1 to n | A community has many members |
| user + community | 0 or 1 row | `unique (community_id, user_id)` |
| community → owner | exactly 1 | Membership with `role = OWNER`, kept by the state machine |
| community → category | 1 to 1 | Foreign key to the catalogue |

## Referential actions

| From | To | On delete |
| --- | --- | --- |
| `community_memberships.community_id` | `communities.id` | CASCADE |
| `community_memberships.user_id` | `auth.users.id` | CASCADE |
| `community_memberships.approved_by` | `auth.users.id` | SET NULL |
| `communities.created_by` | `auth.users.id` | SET NULL |
| `communities.category` | `community_categories.slug` | RESTRICT |

## Derived data

`communities.member_count` is recalculated by `sync_community_member_count` after every insert,
update and delete on `community_memberships`. It counts rows with `status = 'APPROVED'`. It is the
only number the UI shows, and it comes from real rows.
