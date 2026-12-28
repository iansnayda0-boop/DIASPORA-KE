# Phase 6 — Reporting system

## 1. Reportable targets

| `target_type` | `target_id` | Who can report | Validation |
| --- | --- | --- | --- |
| `USER` | auth user id | any verified member | profile must exist; not yourself |
| `PROFILE` | auth user id | any verified member | same as USER; kept for UI clarity |
| `MESSAGE` | message id | conversation participants only | message must exist; not your own message |
| `COMMUNITY` | community id | any verified member | community must exist |
| `EVENT` | event id | any verified member | event must exist; organiser is stored as the reported user |

The server validates the target. A client cannot report a random id. Unknown or
missing targets raise `TARGET_NOT_FOUND`.

## 2. Reasons

`HARASSMENT`, `SPAM`, `IMPERSONATION`, `INAPPROPRIATE_CONTENT`,
`SCAMS_OR_FRAUD`, `HATE_OR_ABUSE`, `THREATS_OR_INTIMIDATION`, `OTHER`.

`OTHER` requires a description of at least 10 characters. The database has the
same check (`reports_other_needs_description`).

## 3. Statuses and transitions

```
PENDING -> UNDER_REVIEW -> ACTION_TAKEN -> RESOLVED
   |            |                |
   +-> DISMISSED+-> DISMISSED    +-> RESOLVED
   +-> RESOLVED
```

`DISMISSED` and `RESOLVED` are terminal. `moderation_set_status()` rejects any
other transition with `INVALID_STATUS_TRANSITION`. The client shows only the
buttons for allowed transitions.

## 4. Duplicate control

A partial unique index allows one open report (`PENDING`, `UNDER_REVIEW`) per
reporter and target. A second attempt returns `ALREADY_REPORTED`. A new report
is allowed after the first one closes. The Express route also applies a rate
limit of 10 reports per hour per member.

## 5. Evidence

When a message is reported, `submit_report()` copies the message content,
sender, conversation id and timestamp into `report_evidence`. Moderators see
that single message, not the whole conversation.

Copying at submission time means a later soft delete by the sender does not
destroy the evidence.

`report_evidence` has no select policy for ordinary users. Only moderators can
read it.

## 6. Reporter confidentiality

- The reported member cannot read the report at all (RLS).
- User-facing endpoints never return `reporter_id`.
- Moderation notifications must not name the reporter. Phase 6 sends no email,
  so today there is nothing to leak; the rule applies to any future notifier.
- `/api/reports/me` returns only the caller's own reports and only the fields in
  the table below.

## 7. What a reporter sees

Reference (first 8 characters), target type, reason, description, status,
submission date, update date and resolution date. No moderator names, no
internal notes, no internal history.

## 8. What a moderator sees

Reporter name, reported member, target details (via the authorised
`moderation_target()` function), the message evidence, status history, actions
and internal notes. Reporter identity is visible to moderators only, because
they must check conflicts of interest.

## 9. Privacy limits of this design

- A moderator can read the reported content after a delete, because the evidence
  is a frozen copy. This is intentional and documented.
- A moderator cannot browse all messages. `moderation_target()` returns the
  message metadata for the reported message only.
- Reports are never deleted. There is no delete path in Phase 6.
