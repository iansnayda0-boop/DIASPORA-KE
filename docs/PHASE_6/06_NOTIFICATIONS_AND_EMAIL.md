# Phase 6 — Notifications and email

## 1. Inspection result

The project has **no notification system**. There is no notifications table, no
notification service, no email client and no Resend dependency. The repository
was inspected at the start of Phase 6 (see `01_SYSTEM_INSPECTION_AND_SECURITY_AUDIT.md`).

## 2. Decision

Phase 6 does not build a notification engine. It records the events that a
future notifier will read, and it does not claim that any message or email is
sent.

What exists today:

- `audit_events` records security-sensitive actions with the actor, target and
  metadata.
- `reports` has status and `resolved_at`, which a reporter can poll through
  `/api/reports/me`.
- The client shows in-app state after each action (success and error alerts).
- Unread message counts come from the database (`list_conversations`), not from
  a client-side counter.

## 3. Notifications that Phase 7 must add

| Event | Recipient | Rule |
| --- | --- | --- |
| New message | the other participant | show a preview only if the conversation is not blocked |
| Report status change | the reporter | never name the reporter or the moderator |
| Warning issued | the warned member | no reporter identity, no internal note |
| Messaging restriction | the restricted member | show the expiry if present |
| Account suspension | the suspended member | point to the support path |
| Report assigned | the assigned moderator | no reporter identity in email |

## 4. Privacy rules for any future notifier

- Never include reporter identity in content sent to the reported member.
- Never include `moderation_notes.note` or `moderation_actions.internal_note`
  in a notification.
- Do not include full private message text in email. A preview of at most 140
  characters is the agreed maximum.
- A blocked pair must not receive "new message" notices from each other.
- Email delivery is not proof that a database write succeeded. Send email after
  the transaction commits, and never make the API response depend on it.

## 5. Email configuration

Resend is not configured. There is no `RESEND_API_KEY` in the environment files.
`12_ENVIRONMENT_CONFIGURATION.md` lists the variable to add when email is
introduced. No email was sent by this phase, and no delivery is claimed.
