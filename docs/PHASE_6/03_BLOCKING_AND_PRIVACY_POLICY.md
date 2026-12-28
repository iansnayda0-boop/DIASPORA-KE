# Phase 6 — Blocking and privacy policy

## 1. What a block is

A block is one row in `public.blocks`: blocker, blocked user, optional private
reason, timestamp. A user can hold one block per target. Self-blocks are
rejected by a database check.

A block hides a pair in **both directions** (`hidden_pair()`). The blocked
member is not told that a block exists.

## 2. Effects of a block (exact policy)

| Area | Effect |
| --- | --- |
| Discovery | Neither member appears in the other's people list. A direct profile URL returns "not found". |
| Suggested connections | Both are removed from each other's suggestions. |
| Connection request | New request in either direction is rejected with "You cannot connect with this member". |
| Pending request | Set to `CANCELLED` when the block is created. The row is kept. |
| Accepted connection | Set to `REMOVED` when the block is created. The row is kept. |
| New conversation | Rejected. |
| Existing conversation | Stays in the list for both. `can_send` is false. Both users see the notice "You cannot send messages in this conversation". |
| Existing messages | Stay stored and readable by the two participants. Not deleted. |
| Reporting | Both members can still report content they can already see. |
| Communities and events | Membership and attendance are not changed. A block does not remove a member from a community or an event. |

### Why the reason stays private

`blocks.reason` is readable only by the blocker. It is not returned by
`list_blocked_users()` and it never reaches the blocked member.

## 3. Unblocking

- Only the blocker can remove the block (`unblock_user`).
- Unblocking does **not** restore cancelled requests or removed connections.
- Unblocking does **not** create a new request or connection.
- After unblocking, the pair can send a new request. They can also send messages
  again in the old conversation, because the conversation row still exists.
- The privacy notice before unblocking says these facts to the user.

## 4. Where blocking is enforced

1. `public.hidden_pair()` in SQL.
2. `send_connection_request()` (Phase 5) already calls it.
3. A trigger on `connection_requests` re-checks it on every insert.
4. `start_conversation()` and `send_message()` check it.
5. `list_connection_suggestions()` (Phase 5) filters it.
6. The discovery repository excludes `blocked_user_ids()` and hides a blocked
   profile view.
7. The client shows the state, but the client is never the control.

## 5. Known limits

- Community member lists and event attendee lists do not hide a blocked pair.
  Both members already share a public group. Phase 6 keeps the group records.
  This is a documented product decision, not a security bug.
- The location filter counts on discovery (`list_profile_countries`,
  `list_profile_cities`) still include blocked members. Only their count is
  affected, not their visibility.
- Blocks are private, so a user cannot see who blocked them. That is deliberate.

## 6. Privacy of profile data

A private profile (`profile_visibility = 'PRIVATE'`) cannot start a conversation
unless an accepted connection already exists. Message start also checks the
existing discovery rules.

## 7. Test evidence

The policy is implemented in SQL. It has **not** been run against a live
database in this environment. The RLS script
`docs/PHASE_6/VERIFICATION/rls_phase6.sql` covers the privacy rules. Blocking
behaviour tests are listed in `10_SECURITY_AND_RLS_TESTING.md`.
