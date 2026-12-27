# Community roles

## The three roles

| Role | Granted by | Rights |
| --- | --- | --- |
| `OWNER` | `create_community`, or ownership transfer | Everything below, plus role changes, ownership transfer, removing organisers |
| `ORGANISER` | The owner | Approve or reject requests, remove ordinary members, edit community details and images |
| `MEMBER` | Joining | Read member-only content |

A role is a column on the membership row (`community_memberships.role`), not on the profile. The
same person can be an owner of one community and an ordinary member of another.

## Checked where

| Action | API check | Database check |
| --- | --- | --- |
| Read a community | Token required | RLS select policy |
| Edit a community | `canManage` from the membership row | `communities: update by managers` policy + column grant |
| Join or request | Token required | `join_community` |
| Approve or reject | — | `review_membership` checks `can_manage_community` |
| Change a role | — | `set_member_role` reads `community_role(...) = 'OWNER'` |
| Remove a member | — | `remove_community_member` checks the actor role and the target role |
| Leave | — | `leave_community` rejects an owner |
| Transfer ownership | — | `transfer_community_ownership` reads `community_role(...) = 'OWNER'` |

The dashboard hides buttons the viewer may not use, but every rule is repeated on the server and in
the database. A modified request cannot grant a role.

## Protections

- `set_member_role` accepts `ORGANISER` and `MEMBER` only. `OWNER` needs the transfer function, so
  an organiser can never promote themselves.
- The role change is rejected when the target is the caller (`CANNOT_CHANGE_OWN_ROLE`), when the
  target is the owner (`CANNOT_CHANGE_OWNER`) or when the target is not an approved member.
- An organiser cannot remove another organiser.
- The owner cannot leave; the last owner can never disappear.
- Column-level grants stop a PATCH from writing `member_count`, `created_by`, `slug` or `id`.

## App roles are separate

`user_roles.role` (`DIASPORA_MEMBER`, `COMMUNITY_ORGANISER`, `MODERATOR`, `ADMINISTRATOR`) is the
platform role from Phase 3. It is not the community role. Phase 4 authorisation uses the community
membership only; the platform role is not consulted for community actions.

## Audit

Role changes are not written to an audit table yet, because Phase 4 has none. Rows keep
`updated_at`, `approved_by` and `approved_at`, so the last approval and the last change time are
available. An audit table is a Phase 7 item.
