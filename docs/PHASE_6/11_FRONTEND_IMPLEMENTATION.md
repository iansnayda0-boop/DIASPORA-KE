# Phase 6 — Frontend implementation

## 1. New features

```
frontend/src/features/
├── messaging/
│   ├── pages/Inbox.tsx
│   ├── pages/ConversationPage.tsx
│   ├── services/messagingService.ts
│   └── types.ts
├── safety/
│   ├── components/Modal.tsx
│   ├── components/BlockUserDialog.tsx
│   ├── components/ReportDialog.tsx
│   ├── pages/BlockedUsers.tsx
│   ├── pages/MyReports.tsx
│   ├── services/safetyService.ts
│   └── types.ts
└── moderation/
    ├── pages/ModerationDashboard.tsx
    ├── pages/ReportsQueue.tsx
    ├── pages/ReportReview.tsx
    ├── pages/ModerationHistoryPage.tsx
    ├── services/moderationService.ts
    └── types.ts
```

Styles: `frontend/src/styles/phase6.css`.

## 2. Routes

| Path | Page | Guard |
| --- | --- | --- |
| `/messages` | Inbox | signed in |
| `/messages/:id` | Conversation | signed in |
| `/blocked` | Blocked members | signed in |
| `/reports` | My reports | signed in |
| `/moderation` | Dashboard | `reports.view` |
| `/moderation/reports` | Queue | `reports.view` |
| `/moderation/reports/:id` | Review | `reports.view` |
| `/moderation/history` | History | `reports.view` |

The guard is a usability check. The API and SQL enforce the rule.

## 3. Navigation

`DashboardLayout` gains: Messages, Blocked members, My reports, and Moderation
(when `me.user.permissions` contains `reports.view`). Existing links stay.

## 4. Public profile actions

`PublicProfile` gains three actions: Send a message, Block and Report. Block and
Report open confirmation dialogs that explain the consequences. Starting a
conversation navigates to `/messages/:id`.

## 5. States handled

- Loading: text or skeleton cards.
- Empty: inbox, blocked list, my reports, queue, history.
- Error: an `Alert` with the server message; the page does not crash.
- Disabled: composer when `canSend` is false, buttons while a request is open,
  moderation actions when `canReview` is false.
- Success: inline notice after an action; the detail refreshes from the server.

## 6. Safety in the client

- Message text renders as text. No HTML injection.
- Strict request bodies; the client never sends a sender id.
- Confirmation before block and before a moderation action.
- The moderation dialog shows the target and the chosen action before submit.
- Unblock explains that old connections are not restored.

## 7. Responsive design

`phase6.css` uses fluid grids and a single breakpoint at 640px:

- bubbles shrink to 90% width;
- the filter grid becomes one column;
- the detail list becomes one column;
- the composer stays above the fold with a two-row text area.

Not viewed in a browser in this environment. Responsive checks are recorded as
NOT TESTED in `14_PHASE_6_VERIFICATION_REPORT.md`.
