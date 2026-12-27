# Community management

## Pages

| Address | Page | Who can use it |
| --- | --- | --- |
| `/communities` | Browse and search public communities | Any signed-in member |
| `/communities/new` | Create a community | Signed-in member with a verified email |
| `/communities/:id` | Community details, members, actions | Signed-in member |
| `/communities/me` | My communities | Signed-in member |
| `/communities/:id/edit` | Edit details and images | Owner and organisers |
| `/communities/:id/manage` | Organiser dashboard | Owner and organisers |

The two management pages also check the role on the server. Hiding a link is not the protection.

## Creating a community

`POST /api/communities` calls `public.create_community(...)` in the database. That function:

1. reads `auth.uid()`; a call without a session is rejected;
2. builds a slug from the name and adds `-2`, `-3`, … until it is free;
3. inserts the community;
4. inserts an `OWNER` membership with `status = APPROVED` and `joined_at = now()`;
5. returns the new row.

Both inserts happen in one transaction. If the second fails, the community is not created. The
client cannot send `created_by`, `member_count` or `slug`: the API schema rejects unknown fields and
the database function ignores them.

A duplicate name is refused by the unique index on `lower(name)` and returns
`409 COMMUNITY_NAME_TAKEN`.

## Details page

Shows the cover image, logo, name, description, country, city, category, member count, visibility,
join policy, the viewer's membership state, the organisers, and the member list when the viewer may
see it.

The action buttons follow the membership state:

| State | Buttons |
| --- | --- |
| Not a member | Join community, or Request to join (per policy) |
| Request pending | Cancel request |
| Approved member | Leave community |
| Owner | Manage community, Edit details (no leave until ownership is transferred) |
| Organiser | Manage community, Edit details, Leave community |

## Organiser dashboard

- Overview: approved member count, pending request count, join policy, viewer role.
- Join requests: approve or reject, with a success message and a refreshed count.
- Members: search, role change, removal, ownership transfer.
- Settings: name, description, country, city, category, visibility, join policy, logo, cover.

## Images

Two private buckets: `community-avatars` (4 MB) and `community-covers` (8 MB). JPEG, PNG and WebP
only.

The browser uploads to `<community-id>/<kind>-<time>.<ext>`. The storage policy checks that the
uploader really manages that community. The API then stores the path and removes the previous
object, so the bucket holds no orphaned files. If the API rejects the path, the fresh upload is
deleted again.

## Not built in Phase 4

- Deleting a community.
- Invitations for private communities.
- Email or in-app notifications. The events that will need them are listed in
  `docs/communities/MEMBERSHIP_WORKFLOW.md`.
