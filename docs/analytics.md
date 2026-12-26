# Analytics & Evidence.dev Dashboard

Pluto writes usage analytics to Azure Table Storage (`ANALYTICS_STORAGE_CONNECTION_STRING`, falling back to `AzureWebJobsStorage`). Tables are created on first write. Every column is a flat scalar.

Privacy: fact tables hold only `userId` (a salted SHA-256 of the Google subject). The email lives in `plutousers` alone. The text of a question or answer is never stored.

## Tables

| Table | Partition key | Row key | One row per |
|---|---|---|---|
| `plutousers` | `user` | `userId` | user: profile, first/last seen |
| `plutosessions` | `userId` | `sessionId` | visit |
| `plutoactivity` | `userId` | `YYYY-MM-DD` | user per active day (retention source) |
| `plutoanalytics` | `YYYY-MM-DD` | time-uuid | question asked |
| `plutofeedback` | `userId` | `messageId` | answer rated (latest vote kept) |
| `plutoevents` | `YYYY-MM-DD` | time-uuid | UI event |

### `plutousers`
`userId, userEmail, role, ageBand, profileCompletedAt, profileUpdatedAt, firstSeenAt, firstSeenDate, lastSessionAt, lastSessionDate, firstQueryAt, device, locale, timeZone`

- `role`: `doctor`, `resident`, `mbbs_student`, `phd_researcher`, `nursing_allied`, `pharmacy`, `other`
- `ageBand`: `under_18`, `18_24`, `25_34`, `35_44`, `45_54`, `55_plus`, `prefer_not_to_say`

### `plutosessions`
`userId, sessionId, startedAt, startDate, lastHeartbeatAt, activeSeconds, endedAt, endReason, isNewUser, isReturningUser, daysSinceLastVisit, daysSinceFirstSeen, role, ageBand, device, locale, timeZone`

- `activeSeconds`: time the tab was visible *and* the reader interacted in the last 60 s. Use this, not `lastHeartbeatAt - startedAt`, for time spent.
- `endedAt` is set only on explicit sign-out. A closed tab has a final heartbeat but no `endedAt`.
- A session is a browser tab; it continues across reloads and ends after 30 minutes without interaction.

### `plutoactivity`
`userId, activityDate, lastActiveAt, daysSinceFirstSeen, role, ageBand, hadSession, hadQuery`

### `plutoanalytics`
`userId, createdAt, messageId, sessionId, conversationId, role, ageBand, isFirstQuery, daysSinceFirstSeen, includeWeb, questionLength, historyCount, status (complete|aborted|error), durationMs, timeToFirstTokenMs, bookHits, webHits, noEvidence, answerChars, errorSections, inputTokens, outputTokens, deployment`

### `plutofeedback`
`userId, messageId, sessionId, conversationId, feedback (helpful|not_helpful), reason, previousFeedback, changeCount, includeWeb, role, ageBand, date, createdAt, updatedAt`

- `reason` (`inaccurate`, `not_relevant`, `incomplete`, `bad_sources`, `other`) is optional and only asked after "Not helpful".
- Join to `plutoanalytics` on `messageId`.

### `plutoevents`
`userId, sessionId, eventName, detail, includeWeb, createdAt`

- `eventName`: `profile_completed`, `suggestion_clicked`, `web_toggled`, `new_chat`, `conversation_opened`, `conversation_deleted`, `history_cleared`, `citation_clicked`, `query_stopped`, `feedback_reason_shown`, `sign_out`.

---

## Viewing Analytics with Evidence.dev

Dashboards live in `apps/analytics/` using [Evidence.dev](https://evidence.dev/) + DuckDB:
- `apps/analytics/pages/index.md` — Total Users, DAU/WAU/MAU, Profile Completion, Helpful Rate, No-Evidence Rate, daily trends.
- `apps/analytics/pages/retention.md` — D1/D7/D30 retention cohorts, sessions, avg active minutes, role/age/device segments, UI events.
- `apps/analytics/pages/quality-latency.md` — Book vs. Web share, error/abort rates, median & P95 duration/TTFT, feedback reasons, latency vs. rating correlation, token usage.

### Setup & Running Locally

1. Install Evidence dependencies once:
   ```bash
   bun install --cwd apps/analytics
   ```
2. Set `ANALYTICS_STORAGE_CONNECTION_STRING` (or `AzureWebJobsStorage`) in `apps/api/.env`. To pre-create all six tables on a new Storage Account:
   ```bash
   bun run --cwd apps/api analytics:init
   ```
3. Sync rows into `apps/analytics/data/` and start the dashboard:
   ```bash
   bun run analytics:sync
   bun run analytics:dev
   ```
   Or build the static site into `apps/analytics/build/` (ready for scheduled CI/static hosting):
   ```bash
   bun run analytics:build
   ```

### Long-Term PostgreSQL Migration

All dashboard pages query standard SQL (`medeula.plutousers`, `medeula.plutosessions`, `medeula.plutoactivity`, `medeula.plutoanalytics`, `medeula.plutofeedback`, `medeula.plutoevents`). When migrating analytics storage from Azure Table Storage to PostgreSQL:
1. Update `apps/api/src/server/analytics.ts` to write into PostgreSQL tables with the same names and columns.
2. Replace `apps/analytics/sources/medeula/connection.yaml` (`type: duckdb`) with `type: postgres` and remove the `read_csv` SQL files—the dashboard pages in `apps/analytics/pages/` continue working without rewriting metrics.

## Not yet captured

- Anything before analytics instrumentation: older rows have no `userId`, session, or profile columns.
- Question text or topic. Add a coarse topic classifier only after deciding it is acceptable to store.
- Sessions longer than the Google token lifetime, and visits where the browser blocks `sessionStorage`.
