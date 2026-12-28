# Phase 7 — Notification catalogue

All wording is produced by
`backend/src/modules/notifications/services/notificationTemplate.service.ts`.
Text is plain; HTML email escaping is applied at render time. Values in
brackets are server-side data, never request-body values.

## Connections

| Type | Trigger | Recipient | In-app text | Email subject | Link | Dedupe key |
| --- | --- | --- | --- | --- | --- | --- |
| `CONNECTION_REQUEST` | `send_connection_request` succeeds | request recipient | "New connection request" / "[name] sent you a connection request." | same as title | `/people/:senderId` | `connection_request:<requestId>` |
| `CONNECTION_ACCEPTED` | `accept_connection_request` succeeds | original sender | "Connection request accepted" / "[name] accepted your connection request." | same as title | `/people/:recipientId` | `connection_accepted:<requestId>` |

## Communities

| Type | Trigger | Recipient | In-app text | Link | Dedupe key |
| --- | --- | --- | --- | --- | --- |
| `COMMUNITY_JOIN_REQUEST` | `join_community` returns `PENDING` | approved OWNER and ORGANISER rows of that community (requester excluded) | "New membership request" / "[name] asked to join [community]." | `/communities/:id` | `community_join_request:<membershipId>` |
| `COMMUNITY_REQUEST_APPROVED` | `review_membership` with `APPROVED` | requesting member | "Membership request approved" / "Your request to join [community] was approved." | `/communities/:id` | `community_review:<membershipId>:APPROVED` |
| `COMMUNITY_REQUEST_REJECTED` | `review_membership` with `REJECTED` | requesting member | "Membership request update" / "Your request to join [community] was not approved this time." | none | `community_review:<membershipId>:REJECTED` |
| `COMMUNITY_MEMBER_REMOVED` | `remove_community_member` succeeds | removed member | "Community membership changed" / "You are no longer a member of [community]." | `/communities` | `community_removed:<membershipId>` |
| `COMMUNITY_UPDATE` | `PATCH /communities/:id` changes at least one field | approved members (actor excluded) | "Community update" / "[community] has new details." | `/communities/:id` | `community_update:<communityId>:<updatedAt>` |
| `COMMUNITY_OWNERSHIP` | ownership transfer succeeds | new owner | "You are now the owner" / "You are now the owner of [community]." | `/communities/:id` | `community_ownership:<communityId>:<newOwnerId>:<timestamp>` |

Image-only changes (`PUT` / `DELETE /communities/:id/image`) do not call the
update trigger, so they do not notify members.

## Events

| Type | Trigger | Recipient | In-app text | Link | Dedupe key |
| --- | --- | --- | --- | --- | --- |
| `EVENT_CREATED` | `create_event` succeeds with a linked community | approved members of that community (organiser excluded) | "New community event" / "A new event is open: [title]." | `/communities/:communityId` | `event_created:<eventId>` |
| `EVENT_UPDATED` | `PATCH /events/:id` changes title, start, end, venue, location, city, country, format or visibility | `GOING` attendees (actor excluded) | "Event updated" / "Details changed for [title]. Check the new time or place." | `/communities/:id` or `/dashboard` | `event_updated:<eventId>:<hash of changed state>` |
| `EVENT_CANCELLED` | `cancel_event` succeeds | `GOING` attendees (actor excluded) | "Event cancelled" / "[title] was cancelled." | `/communities/:id` or `/dashboard` | `event_cancelled:<eventId>` |
| `EVENT_RSVP_CONFIRMED` | `rsvp_event` succeeds (`GOING`) | the member who RSVP'd | "RSVP confirmed" / "Your place is confirmed for [title]." | `/communities/:id` or `/dashboard` | `event_rsvp_confirmed:<eventId>:<userId>:<rsvpAt>` |
| `EVENT_RSVP_CANCELLED` | `cancel_rsvp` succeeds | the member who cancelled | "RSVP cancelled" / "Your place for [title] was cancelled." | `/communities/:id` or `/dashboard` | `event_rsvp_cancelled:<eventId>:<userId>:<cancelledAt>` |

A full event, a closed registration or a cancelled event rejects the RSVP in
SQL before any notification is sent. A repeated RSVP is rejected by SQL
(`ALREADY_RSVPED`), so no duplicate confirmation is created.

## Messaging

| Type | Trigger | Recipient | In-app text | Link | Dedupe key |
| --- | --- | --- | --- | --- | --- |
| `MESSAGE_RECEIVED` | `send_message` succeeds | other conversation participant(s) | "New message" / "[name] sent you a private message. Open Diaspora KE to read it." | `/messages/:conversationId` | `message:<conversationId>:<UTC minute>` |

- Message content is never copied into the notification or email.
- The database rejects a message between blocked members, so a blocked pair
  cannot trigger this notification.
- One notification per conversation per minute batches rapid sequences.

## Moderation

| Type | Trigger | Recipient | In-app text | Link | Dedupe key |
| --- | --- | --- | --- | --- | --- |
| `REPORT_STATUS_CHANGED` | report reaches `ACTION_TAKEN`, `DISMISSED` or `RESOLVED` through `moderation_set_status` or `moderation_add_action` | reporter | "Report update" + neutral outcome wording | `/reports` | `report_status:<reportId>:<status>` |
| `MODERATION_WARNING` | action `WARN_USER` | reported user | "Warning from moderation" + official reason | none | `moderation_action:<actionId>` |
| `MODERATION_RESTRICTION` | action `RESTRICT_MESSAGING` | reported user | "Messaging restriction" + official reason | `/account/restricted` | `moderation_action:<actionId>` |
| `MODERATION_SUSPENSION` | action `SUSPEND_ACCOUNT` | reported user | "Account suspended" + official reason | `/account/restricted` | `moderation_action:<actionId>` |
| `MODERATION_CONTENT_REMOVED` | action `REMOVE_CONTENT` | reported user when the report has a reported user | "Content removed" + official reason | none | `moderation_action:<actionId>` |

Never included: internal moderation notes, moderator identity, reporter
identity, evidence text.

## Account

| Type | Trigger | Recipient | In-app text | Link | Dedupe key |
| --- | --- | --- | --- | --- | --- |
| `ACCOUNT_SUSPENDED` | admin sets account status `SUSPENDED` | target user | "Account status changed" / suspension notice | `/account/restricted` | `account_status:SUSPENDED:<expiresAt or none>` |
| `ACCOUNT_RESTORED` | admin sets account status `ACTIVE` | target user | "Account restored" | `/dashboard` | `account_status:ACTIVE:<expiresAt or none>` |

Account notifications ignore notification preferences (always in-app and email).

## System

`SYSTEM_ANNOUNCEMENT` exists in the type catalogue and has the `system`
preference toggle. No automatic trigger uses it yet; it is reserved for a future
administrative announcement tool.

## Deliberately excluded events

- Connection reject, cancel and remove: no notification (avoids unwanted
  contact and reveals nothing about the other member's choice).
- Community leave, decline of a cancelled request, role changes: no
  notification (role changes are administrative and visible on the community
  page).
- Report assignment, internal notes, every small interaction: no notification.
- Revoking an account restriction: not implemented yet (see completion report).

## Destination caveat

Connection and event pages from Phase 5 are not built in the web client.
Notifications therefore point to pages that exist today and that the recipient
may open:

- connection actions → `/people/:id` (public profile)
- community events → `/communities/:id`
- standalone events → `/dashboard`
