# ADR 0025: A character as its table sees it, and the GM's look at the players' view

- **Status:** Accepted (2026-12-23)
- **Jira:** VTTER-233. Builds on [ADR 0003](0003-backend-dynamodb-lambda.md) (signed links),
  [ADR 0017](0017-live-shared-table.md) (the live table) and [ADR 0022](0022-npc-and-foe-portraits.md) (one-way keys).

## Context

Everyone at a Game's table may open any character's sheet and see its portrait. A character's record holds its owner's `sub` and
private notes, and its portrait is stored under `<sub>/<character id>`, which a signed link would show. The GM also wants to check
what players see, and a page that guesses it from the GM's own view could be wrong.

## Decision

- **The sheet:** `GET /games/:id/characters/:characterId`, through the caller's member pointer. The character is found among those
  at the table, so no owner is ever named. `sharedSheet` builds the answer field by field from the GameSet's sheet definition.
- **Private fields:** a field in a GameSet's `sheet.json` may say `"private": true` (Emberreach: Notes). Only the character's owner
  is sent it. Everyone else, the GM included, gets its label in `keptBack`. The one-line `summary` may not name one.
- **The portrait:** `GET /games/:id/characters/:characterId/portrait` answers with the image itself as a `data:` address, or null. An
  image is at most 200 KB, and the page reads each once. Nothing is moved in the bucket, and no link or key leaves the API.
- **The players' view:** `?as=player` on `GET /games/:id/live`, `/stage/map`, `/stage/image` and `/portraits`. When the GM asks, the
  API builds the answer for a viewer whom no id matches, through the same filters as any player's. It does nothing for a player,
  and no change to the table reads it.

## Consequences

- No new item kind, index, bucket or IAM action.
- A portrait a player uploaded for themselves is now seen by the tables they bring that character to. The upload says so.
- The players' view is that of a player with no character: what only one player is asked or told isn't in it.
- A new read that the GM's page makes of the table needs `viewerOf` too, or the players' view would show the GM's.
