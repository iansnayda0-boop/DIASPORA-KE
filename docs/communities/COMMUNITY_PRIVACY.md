# Community privacy

## Public and private

| | `PUBLIC` | `PRIVATE` |
| --- | --- | --- |
| Listed on `/communities` and in search | yes | **no** |
| Details page by direct link | any signed-in member | any signed-in member |
| Member list | any signed-in member | members only |
| Community images | any signed-in member | members only |
| Join | per join policy | per join policy |
| Appears on a public profile | yes | no |

The API never lists a private community: the browse query asks for `visibility = PUBLIC`, and an
explicit `visibility` filter cannot widen it. `GET /api/communities/countries` and `/cities` count
public communities only.

## Why a private community can still be opened by link

A private community is unlisted, not unreadable. The link is shared in conversation by its owner,
and the details page shows the summary so the visitor can ask to join. Phase 4 has no invitation
table yet, so this is the only way a private community can grow.

What stays protected: the member list, the member images and every write. A visitor who is not a
member cannot read the member list (`403`), cannot read the images (storage policy), and cannot
change anything.

## Private community and approval

Set both `PRIVATE` visibility and `APPROVAL` join policy for a community that should not grow
without a decision. With `OPEN` policy, anyone holding the link joins at once.

## Members-only content in Phase 4

Phase 4 has no posts, events or files. The protected items are the member list, the images and all
management actions. Later phases will add content with the same rule: `is_community_member(id)`
must be true.

## Removing a member

A removed member immediately loses access: the status becomes `REMOVED`, so
`is_community_member()` is false and the RLS policies and storage policies stop serving that data on
the next request.

## Data that is never exposed

- Email addresses of members.
- Exact home addresses (only country and city exist).
- `approved_by` internals in the member list (the API returns the role and dates, not the approver
  id).
- Community rows of other private communities, except through a direct link.
