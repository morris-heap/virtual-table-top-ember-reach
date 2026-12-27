### 2026-12-27 — Reporting a problem from inside the app (VTTER-336)

**Decision**

- **Report a problem** is in the user menu, so it is on the table screen and every other signed-in page. It opens a small form over the
  page: what happened, and whether something broke, was confusing or is an idea. Nothing under it reloads.
- **The app fills in** the page's address with nothing after a `?` or `#`, the build (its commit), the browser and the window's size. The API adds the
  time, the sender's public player ID, and the GameSet and version of the Game the page belongs to, if the sender is in it. The form shows all of
  it before it is sent.
- **Never in a report:** a Cognito id, an email address, a sign-in token, chat or anything on a sheet. An email address or token written into the
  text is taken out by the API.
- **Reports are records in the app's own table**, kept 180 days. No API route returns one, for anyone. The project's owners read them
  with `npm run reports` in `api/`, with their AWS profile.
- **Limits:** 2,000 characters a report, and 10 an hour from one person.

**Why:** Alpha testers (VTTER-13) should say what went wrong the moment it happens. A Jira ticket from each report would need a stored
Jira key. 180 days outlasts a round of testing.

**Affects:** app/ (the user menu, `ReportDialog.tsx`, `engine/report.ts`), api/ (`POST /reports`, `report-store.ts`, `scripts/reports.ts`). No game
rule, GameSet or infra changed.
