# Membership workflow

## States

| Status | Meaning |
| --- | --- |
| `PENDING` | A request waits for an owner or organiser |
| `APPROVED` | A member in good standing |
| `REJECTED` | A manager declined the request |
| `REMOVED` | A manager removed the member |
| `LEFT` | The member left |

There is one row per member per community (`unique (community_id, user_id)`). A new request updates
that row, so duplicates are impossible even if a button is pressed twice.

## Joining an open community

1. The member presses **Join community**.
2. `POST /api/communities/:id/join` calls `join_community(id)`.
3. The function reads `auth.uid()`, checks that the community exists, and checks for an existing
   row.
4. It inserts or updates the row with `status = APPROVED`, `joined_at = now()`.
5. The trigger recalculates `communities.member_count`.
6. The response returns the community with `viewer.status = APPROVED`.

## Requesting membership (approval policy)

Same call. The difference is step 4: the row is stored as `PENDING` and `joined_at` stays null. A
pending member is **not** a member: `is_community_member()` is false, so no member-only data is
readable.

## Cancelling a request

`DELETE /api/communities/:id/request` deletes the caller's own pending row. Another member's row
cannot be touched: the function filters on `auth.uid()`.

## Reviewing a request

`PATCH /api/communities/:id/requests/:membershipId` with `{ "decision": "APPROVED" }` or
`{ "decision": "REJECTED" }` calls `review_membership`.

The function refuses, in this order:

1. a caller who does not manage the community (`403`);
2. a membership id from another community (`404`);
3. a request that is not pending (`409 ALREADY_REVIEWED`);
4. **the requester reviewing their own request** (`403 CANNOT_REVIEW_OWN`).

Approval sets `status`, `approved_at`, `approved_by` and `joined_at`. Rejection sets the status and
clears the approval fields.

## Leaving

`POST /api/communities/:id/leave` calls `leave_community`.

- An owner gets `409 OWNER_MUST_TRANSFER`. The community must never be left without an owner.
- Anyone else with an approved membership gets `status = LEFT`.
- A former member may request again later; the same row is reused.

## Removal

`DELETE /api/communities/:id/members/:membershipId` calls `remove_community_member`.

- The owner may remove members and organisers.
- An organiser may remove ordinary members only.
- Nobody may remove the owner (`409 CANNOT_REMOVE_OWNER`).
- A manager cannot remove themselves; they must use **Leave**.

## Ownership transfer

`POST /api/communities/:id/transfer-ownership` with `{ "userId": "<member>" }` calls
`transfer_community_ownership`.

- Only the current owner may call it.
- The new owner must be an approved member.
- The new owner becomes `OWNER`; the old owner becomes `ORGANISER`.

## Notifications for Phase 7

These events should raise a notification later. Phase 4 has no notification store, and it does not
pretend to send email:

| Event | Data a notification needs |
| --- | --- |
| New request | community id, requester user id |
| Request approved | community id, member user id, approver id |
| Request rejected | community id, requester id, approver id |
| Member removed | community id, member id, remover id |
| Ownership transferred | community id, old owner id, new owner id |
| Role changed | community id, member id, actor id, new role |

The API already returns enough detail after each action for a future notification service to read
the same events.
