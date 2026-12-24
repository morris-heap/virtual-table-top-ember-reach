# ADR 0003: Backend on AWS: DynamoDB and Lambda

- **Status:** Accepted (2026-11-21)
- **Jira:** VTTER-57 (in VTTER-51, Backend epic)
- **Supersedes:** [ADR 0002](0002-backend-postgres.md) (Cloudflare Worker + Optilogic Postgres)

## Context

ADR 0002 put heroes in the Optilogic Postgres test environment, behind a Cloudflare Worker. That environment
restarts and drops its firewall rules, so the Worker needed Hyperdrive, a firewall self-repair path, a 10-minute
cron and six scripts just to stay connected. We now have an AWS project (ember-reach, new AWS experience,
Region **us-east-2**, Free plan with credits) and want the whole backend in one place.

## Decision

- **Database:** **DynamoDB**, on-demand, table `emberreach-characters` (renamed to `vtter-game` on
  2026-11-25, VTTER-94: the table holds every kind, not only characters). **One item per hero**: partition key
  `ownerId`, sort key `id`. Top-level sheet fields are attributes. Skills, wounds, attacks, talents and spells are
  native DynamoDB maps and lists on the item (never JSON strings). Derived numbers (max Grit/Ember, Dodge, Will,
  Speed) still aren't stored. Deletion protection and point-in-time recovery are on, and the table is retained if
  its stack is deleted.
- **Reads after writes:** single-hero reads are strongly consistent, and a list is a `Query` on the owner's
  partition (also consistent). A save is one `UpdateItem` that replaces the sheet and keeps `createdAt`.
- **API:** a **Lambda function** (Node.js 22, arm64, 256 MB, on-demand) behind an **API Gateway HTTP API**. Every
  route goes to the function. Routing, validation and CORS are unchanged in `api/src/handler.ts` (the gateway answers CORS since VTTER-279), and
  `api/src/lambda.ts` adapts API Gateway events to it. The stage was throttled to 10 requests/s (burst 20) because
  anyone could call it until login existed; it is 50 (burst 250) since VTTER-279 (amendment below). The function's role can only Get, Query, Update and Delete items in the table.
- **Owners until users exist:** unchanged: `X-Owner-Id` (a client UUID) until VTTER-53 (now replaced by Cognito sign-in, [ADR 0004](0004-auth-cognito.md)). Because the owner is
  part of the key, one owner can't read, change or delete another's hero. Saving under an id another owner uses
  just creates your own hero with that id.
- **Infrastructure as code:** AWS CDK (TypeScript) in `infra/`, with three stacks: `EmberreachData` (table, with
  termination protection), `EmberreachApi` (function and HTTP API, which finds the table by name, so there's
  no cross-stack export) and `EmberreachGithubDeploy` (one-time).
- **Deploy:** `.github/workflows/api.yml` runs the API tests and `cdk synth` on PRs. On pushes to `main` it
  assumes `emberreach-github-deploy` through **GitHub OIDC** (environment `aws`, no stored AWS keys) and runs
  `cdk deploy`. That role can only assume the CDK bootstrap roles.
- **Secrets:** none. Local tools use the AWS CLI profile `ember-reach` (`aws login`), and the function uses its role.

## Alternatives considered

- **Keep the Cloudflare Worker and call DynamoDB from it:** the smallest code change, but it needs a long-lived
  AWS access key stored as a Worker secret, and it keeps two clouds.
- **Lambda Web Functions:** these need a Node.js server listening on a port. Our handler is a plain
  request → response function, so an Event Function behind HTTP API fits without a server.
- **Lambda Function URL instead of HTTP API:** cheaper, but has no throttling, and the API is unauthenticated for now.
- **Split items (one per skill, wound…), mirroring the old child tables:** more writes and code, with no query that
  needs them.
- **Aurora/RDS Postgres:** keeps SQL, but costs money while idle and needs a VPC.

## Consequences

- Cost: inside the Free plan credits at this size. Lambda, HTTP API and DynamoDB on-demand all bill per request.
- *Update 2026-12-16 ([ADR 0017](0017-live-shared-table.md), VTTER-87):* a WebSocket API and a second small function
  join the stack to nudge open Game pages. Its socket records live in the same table with a `ttl`; no state goes over it.
- The "real columns and child tables" rule from ADR 0002 is replaced: sheet fields are item attributes, and lists
  are native lists and maps. The API still checks every value against `/data`.
- Gone: Hyperdrive, Optilogic firewall repair, the cron, `pg`, SQL migrations and Cloudflare deploys. Changing the
  item shape is a code change (and, if needed, a backfill script), not a migration file.
- The old Optilogic test rows are not migrated. They were test data.
- **Portraits (VTTER-55)** live in the private S3 bucket `emberreach-portraits-<account>` (stack `EmberreachData`, same Region),
  one object per hero at `<ownerId>/<heroId>`. The bucket blocks all public access, encrypts at rest and requires TLS.
  The browser never gets a public URL: `POST /characters/:id/portrait` (`{contentType, size}`) returns a signed PUT URL
  for exactly that type and size, `GET` returns a signed read URL (404 if none), and `DELETE` removes it. Only the hero's
  owner can ask, and the key is built from the verified token's `sub`. The app crops and shrinks every image to 256×341 and sends WebP (JPEG where the browser cannot), and the API accepts only those, up to 200 KB. `GET /portraits` returns signed URLs for all of the owner's heroes in one call, for the hero lists. Limits (5-minute URLs)
  are in `data/app.json` `portrait`. Deleting a hero deletes its portrait. The portrait is not an attribute on the
  hero item, because a sheet save replaces the whole item.

## Amendment 2026-12-24: the request limit (VTTER-279)

The API takes **50 requests a second, with bursts of 250**, for everyone together. It was 10 and 20, set before sign-in existed.

**Measured on the live site** (2026-12-24, two test accounts, one page at a time, preflight checks included):

| Page | Requests | When |
|---|---|---|
| Home, first after signing in | 18 to 22, half of them preflights | 18 of them within 10 ms |
| Home, opened again | 9 to 13 | preflights are cached for a day |
| A Game | 20 or 21, 7 of them preflights | over 2 seconds |

One first Home had a request refused with nobody else on the site.

**The cause was two limits, not one** (CloudWatch, by the hour, 2026-12-21 to 24). The account could run only **10 Lambda
functions at once**, a common start for a new AWS account, where the documented default is 1,000. Every hour with server
errors had exactly as many Lambda throttles (19, 3, 2 and 1), at a peak of 10 running. The hour of the failure in the ticket
also had 56 refusals in the 400s, most likely the gateway's own limit; the metric doesn't split them by code.

**So the Lambda quota has to rise too.** Six first Homes at once are up to 66 function runs (preflights left out), so 10 can't
carry them, whatever the gateway allows. The quota is an account setting, not part of the CDK: Service Quotas, Lambda, *Concurrent
executions* (`L-B99A9384`), to 1,000, asked for on 2026-12-24. It costs nothing by itself. Until AWS grants it, the retries below soften the refusals.

**Why these numbers.** Six people opening Home together for the first time make up to 6 × 22 = 132 requests at once, and the
same Game right after makes 6 × 21 = 126 more: 258 over a few seconds, which a burst of 250 refilled at 50 a second holds.
A table in play is far below 50 a second. A larger group can still be refused for a moment, so the app tries again.

**The gateway answers preflights.** It used to run the function for each one. Now the CORS settings are on the HTTP API, so
those requests never reach the function. API Gateway then ignores the function's own CORS headers, which local copies still use, so the two
must say the same.

**A refused request is tried again** (`app/src/api/request.ts`): up to three more times, further apart and at random. Only a
GET is repeated after no answer or a 503, because a change may have been saved. The message no longer blames only the connection.

**Cost.** Requests are billed one by one, so real use costs the same as before. The limit caps a flood: at 50 a second it is
4.3 million requests a day, five times what the old limit allowed.
