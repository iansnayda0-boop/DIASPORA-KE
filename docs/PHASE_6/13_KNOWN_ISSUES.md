# Phase 6 — Known issues

Severity: **High** blocks safe release. **Medium** needs a fix soon.
**Low** is cosmetic or planned.

| # | Severity | Issue | Effect | Plan |
| --- | --- | --- | --- | --- |
| 1 | High | Migrations 0019–0028 are not applied, and no database code has ever run. | Every database claim is unverified. Messaging, blocking, reporting and moderation cannot be used yet. | Apply in order, then run the RLS script. |
| 2 | High | No live RLS or multi-account test was run. | Isolation is designed and statically reviewed, not observed. | Run `VERIFICATION/rls_phase6.sql` with four real accounts. |
| 3 | High | The frontend was not viewed in a browser. | Layout, dialogs and mobile behaviour are unverified. | Open each page at 1440, 768 and 375 width. |
| 4 | Medium | Messaging is not realtime. | A new message appears after the page loads or after a send; there is no live update while idle. | Documented. Add Supabase Realtime or polling in Phase 7. |
| 5 | Medium | Rate limiting is in memory per process. | A restart clears the counters; several instances do not share them. | Move to a shared store before scaling out. |
| 6 | Medium | No notification or email system. | Users are not told about messages, report decisions or warnings outside the app. | Phase 7. |
| 7 | Medium | Account deletion would cascade reports and evidence. | A deleted reporter removes moderation history. | Decide anonymisation before building deletion. |
| 8 | Medium | Phase 5 client pages for events and connections are still missing from `AppRoutes`. | Event and connection journeys cannot be completed in the browser, and safety actions are not on those pages. | Build the Phase 5 pages. |
| 9 | Low | Discovery location counts still include blocked members. | Only a count is affected, not visibility. | Add a filter later. |
| 10 | Low | Community and event member lists do not hide a blocked pair. | Two blocked members can both appear in a group list. | Product decision; documented in `03_BLOCKING_AND_PRIVACY_POLICY.md`. |
| 11 | Low | No "who blocked me" visibility. | By design. | None. |
| 12 | Low | Moderator read access to a report detail is not itself audited. | Only actions are audited. | Consider a read log in Phase 7. |
| 13 | Low | `0028` RBAC overrides Phase 6 `is_moderator()`. | Phase 6 moderation needs a role with `reports.manage`; a plain compatibility `MODERATOR` row without RBAC grants may be denied by SQL. | Assign the `moderator` role through the admin module. |
