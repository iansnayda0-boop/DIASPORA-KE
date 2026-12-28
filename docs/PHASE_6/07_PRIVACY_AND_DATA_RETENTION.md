# Phase 6 — Privacy and data retention

## 1. Data collected

Phase 6 stores only what the features need:

| Data | Table | Why |
| --- | --- | --- |
| Who talks to whom | `conversations`, `conversation_members` | deliver messages |
| Message text, sender, time | `messages` | the conversation itself |
| Read cursor | `conversation_members.last_read_at` | unread counts |
| Block pair and private reason | `blocks` | stop contact |
| Report target, reason, description | `reports` | moderation review |
| Frozen message evidence | `report_evidence` | review after a delete |
| Moderator decisions | `moderation_actions`, `moderation_notes` | accountability |
| Security actions | `audit_events` | traceability |
| Restriction kind and expiry | `account_restrictions` | enforcement |

It does not collect exact addresses, GPS data, immigration status, financial
records, documents or private contact details.

## 2. Message confidentiality

- Only the two participants can read a conversation (RLS).
- Moderators cannot list or read conversations. They read one reported message
  from `report_evidence`, and `moderation_target()` returns metadata only.
- Application logs do not print message text. The client never sends message
  content in a URL.
- Message rendering uses React text nodes. There is no
  `dangerouslySetInnerHTML` anywhere in Phase 6.

## 3. Reporter confidentiality

The reported member cannot read the report. Report responses for members omit
`reporter_id`. Moderation notifications must not name the reporter. See
`04_REPORTING_SYSTEM.md` section 6.

## 4. Deletion and retention

| Record | Rule | Retention |
| --- | --- | --- |
| Message (sender removes it) | soft delete: `deleted_at` set, content hidden from the conversation | kept indefinitely in Phase 6 |
| Message reported | evidence copy written at report time | kept with the report |
| Report | no delete path | kept indefinitely |
| Moderation action / note | append only | kept indefinitely |
| Audit event | append only | kept indefinitely |
| Block | deleted on unblock | no history kept |
| Account restriction | `revoked_at` marks the end; row kept | kept indefinitely |

There is no automatic purge job yet. Phase 6 does not claim compliance with any
law. A retention schedule (for example "delete closed reports after 24 months")
is a policy decision for the project owner. The audit and report tables are
append-only by design, so any purge must be a controlled administrative job, not
a user action.

## 5. Account deletion

The project has no user-facing account deletion flow. If one is added:

- the `auth.users` row cascades to `profiles`, `conversations`,
  `conversation_members`, `messages` and `blocks` (they use `on delete cascade`);
- `reports.reporter_id` also cascades, which would remove the report **and its
  evidence** through the evidence foreign key. That is not acceptable when a
  moderation case is open or was decided;
- `audit_events.actor_id` becomes null but the row stays;
- `moderation_actions.moderator_id` would block the delete (no cascade).

Before any deletion flow is built, the project must decide to either anonymise
the reporter instead of deleting, or keep reports with a null reporter. This
document records the risk. Phase 6 does not implement deletion and does not
claim to have solved it.

## 6. Privileged access

Privileged reads are auditable through `audit_events` for actions. Plain reads
of a report detail are not logged, because the report itself already records who
handles it (assignment) and the moderator role is narrow. A read-audit trail is a
possible Phase 7 improvement.
