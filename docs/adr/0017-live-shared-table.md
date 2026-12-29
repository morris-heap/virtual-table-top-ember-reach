# ADR 0017: The live shared table

- **Status:** Accepted (2026-12-16)
- **Jira:** VTTER-87 (in VTTER-46, UI / UX). Builds on [ADR 0006](0006-games.md) (member pointers), [ADR 0012](0012-presence.md)
  (presence), [ADR 0014](0014-gamesets-and-property-tables.md) (points 9–10: audiences, numbered live state) and the
  [hero live state decision](../decisions/2026-12-06-hero-live-state.md). Unblocks VTTER-88, VTTER-36, VTTER-156,
  VTTER-157, VTTER-230, VTTER-233 and VTTER-234.

## Context

A Game has members, a GM, an adventure and heroes, but each member saw only their own page: nothing reached anyone else
until they reloaded. Play needs shared state that every member sees change within a second: each hero's chips, the GM's
Dread, and each hero's live Grit, Ember, Wounds, Down and Supply die. The Ember deck, the current scene, foe Grit and
conditions come later, with the stories that build those mechanics (VTTER-36, VTTER-156).

The backend so far is stateless: a Lambda behind an HTTP API, on one DynamoDB table ([ADR 0003](0003-backend-dynamodb-lambda.md)).
The whole HTTP API was throttled to 10 requests a second (50 since VTTER-279, [ADR 0003](0003-backend-dynamodb-lambda.md)). The choice was a WebSocket, or polling the REST API.

## Decision

- **An API Gateway WebSocket API that only nudges.** After a change is saved, the API sends each socket open on that
  Game's page `{"type":"changed","rev":N}` (or `{"type":"roster"}` when the Game itself changed: a member joined, left or
  picked a hero). The page then reads its own view over REST. **No game state ever goes over the socket**, so what a member
  may see is decided in one place, the REST read, which is where audiences will be filtered (foe sleeves face down,
  hidden checks) as they arrive. A page that already has change N reads nothing.
- **A single-use ticket opens the socket.** A browser can't put an `Authorization` header on a WebSocket, and a token in a
  URL lands in logs. So the page asks `POST /games/:id/live/ticket` (members only, through the member pointer) for a
  random 128-bit ticket naming the member and the Game. It works once (taken with a conditional `DeleteItem`) and expires
  after `live.ticketSeconds` (30). `$connect` also checks `Origin` against the app's origins and that the member is still
  in the Game.
- **The live state is one item per Game in the GM's partition:** `(gmId, live#<gameId>)`, kind `live`, holding `rev`,
  `table` (the table's own values, Dread in Emberreach; `dread` before 2026-12-18, still read), `heroes` (a map by hero
  id; the API sends it as `characters`, VTTER-253), `lastChange` and `updatedAt`. Since 2026-12-18 (VTTER-229, GameSet alignment) which values a hero and the table
  hold is the Game's GameSet's (`data/gamesets/<id>/character.json`), so this code names none of them. It is never on the hero record or the member pointer
  (decision 2026-12-06). It is written whole, with a condition on `rev`, so **every change is numbered**: one sent from an
  older number gets a 409 with the fresh state, and nothing is written. Before the first change nothing is stored; a read
  builds the state from the sheets (Grit and Ember at their maximums) and an empty table value (Dread began at the number of players before VTTER-281). Values above a
  new sheet maximum are held to it on every read.
- **Who may change what** follows the decision: a hero's owner or the GM sets that hero's values, only the GM sets Dread,
  anyone else gets a 403, and a non-member gets the same 404 as for a Game that doesn't exist. A request names values, never
  a result ("deal 5 to Ash" is a 400): applying rules is the engine's job, later. Chips are held to the cap (5 + level) and
  Mythic chips to the two that exist across the table, from `data/core.json`.
- **Sockets are items in the same table:** `(conn#<gameId>, <connectionId>)`, kind `connection`, with the member's id, and
  `(_conn, <connectionId>)`, kind `connection-lookup`, because `$disconnect` only knows the connection id. Both carry a
  `ttl` (`live.connectionTtlSeconds`, 2 hours, when API Gateway closes a socket anyway). Tickets are `(_ticket, <hex>)`,
  kind `ticket`, with a `ttl`. Listing a Game's sockets is one `Query` on its own partition. No new table, no new index,
  no stream.
- **Two functions.** The REST function (`emberreach-api`) writes the state and sends the nudges with `PostToConnection`
  (`execute-api:ManageConnections` on the live stage, and nothing else new). A socket API Gateway reports gone, or one whose
  member has left the Game, is deleted. A failed nudge never fails the change. A small new function (`emberreach-live`)
  handles `$connect`, `$disconnect` and `$default`, with only `GetItem`, `UpdateItem` and `DeleteItem`.
- **The page** pings every `live.pingSeconds` (300), inside API Gateway's 10-minute idle timeout, and reconnects with a
  fresh ticket, backing off from 1 s to 30 s. While it has no socket (the local dev server, or reconnecting) it re-reads the
  state every heartbeat (25 s), so it always catches up.
- **Presence stays on the heartbeat** for now ([ADR 0012](0012-presence.md)). Moving it onto the socket is a follow-up.

## Consequences

- **A change shows within about a second:** one write, one `Query` and one `PostToConnection` per open page, then each page's
  REST read.
- **Cost** (us-east-2, at API Gateway's published WebSocket prices of about $1 per million messages and $0.25 per million
  connection minutes): a 4-hour session with 5 pages open is 1,200 connection minutes and a few thousand messages (pings
  every 5 minutes, plus one nudge per page per change), well under a cent. Each change adds one conditional write of the
  state item (a few KB), one `Query`, and one REST read per open page. Each socket costs two writes on connect, a read and
  two deletes on disconnect, and a ticket write and delete. At our size this is cents a month, inside the Free plan's credits.
- **Reads still go through the REST throttle**, but one read per page per change is far less than polling every second.
- **A new surface to secure:** the WebSocket API. It carries no data, needs a ticket only a member can get, and checks
  `Origin`, so the worst a stranger can do is open nothing.
- **Direct changes aren't in a roll log yet.** The decision says each direct change goes in the log; until VTTER-88 builds
  the table log, the state keeps `lastChange` (player ID and what changed), shown on the page.
- **Not built here:** the Ember deck, foe Grit and rule-driven changes by the engine. Conditions and the end-of-adventure
  write-back came with VTTER-229 (amendment below).

## Amendment 2026-12-18: the stage (VTTER-222)

The state item also holds the **stage**: `{ sceneId, mapId, rev }`, the scene the GM moved to, the map on the stage (one of
the GM's own, by bare UUID) and the change number that last set it. An item written before has none, which reads as an empty
stage. A third change kind, `stage`, is the GM's alone (403 otherwise): `{ sceneId }` puts up that scene's stage map or
clears the stage, and `{ sceneId, mapId }` puts up another of the GM's maps, or none (`null`). It is numbered, refused when
stale and nudged like every other change, and its log line never names the scene.

The REST view is filtered by role as before: the GM gets `sceneId` and `mapId`; every other member gets only whether a map is
up and the stage's change number, because a scene's id can give the story away. Members read the map itself from
`GET /games/:id/stage/map`, through the member pointer, from the GM's partition: the GM gets the whole map, everyone else
`playerViewOfMap` ([ADR 0011](0011-layered-map-objects.md)). A page reads it again only when the stage's change number moves.
[Decision](../decisions/2026-12-18-scenes-for-play.md).

## Amendment 2026-12-18: the rest of a hero's live state, and the write-back (VTTER-229)

Each hero's entry also holds `conditions` (ids from `data/core.json` `conditions`, §6.9), `oathSpent`, `oathbreaks`
(0 to `oathbreaks.max`) and `leftPlay` (one of the GameSet's causes, or null). The owner or the GM sets them like the rest.
Two internal fields are never sent and never set by a request: `memberId` (who brought the hero, a Cognito id kept so a
swapped-out hero can still be written back) and `start` (the sheet's Wounds and Supply die when the hero came in). An entry
stored before reads as no conditions, the Oath unspent, in play, and `start` equal to its own values. The state item also
holds `runId`, which names this run of the adventure.

**`POST /games/:id/live/end`**, body `{ rev }`, is the GM's alone (in a solo Game that is its player). A non-member gets
the usual 404, anyone else a 403, and a stale `rev` a 409; in each case nothing is written. Each hero in the state, swapped-out
ones too, is **written back** as changes, not copies ([decision](../decisions/2026-12-06-hero-live-state.md), point 7):
the Wounds gained and healed since `start`, the Supply steps, and `leftPlay` through `markLeftPlay`. These are applied to the
hero record as it stands, with one conditional `UpdateItem`. The condition is that the record is unchanged since the read
(an owner's save in between is read again) and doesn't already hold the key `<gameId>#<runId>` in `writeBacks`, where the newest
`live.writeBacksKept` keys are kept. So a repeated write-back changes nothing. `writeBacks` never leaves the API.
`lastWriteBack` (the Game's name, when, and the counts) is shown to the owner on the sheet. Then the table starts a new run:
no heroes, a new `runId`, the stage cleared, and a pot of tokens back in the bag (a pot that is a number is kept). Ending again finds no heroes and writes nothing. A member who
**leaves or is removed** is written back the same way before their pointer goes, and their entries leave the state. Deleting a
Game writes nothing back. No new IAM action: the write-back is a `GetItem` and an `UpdateItem`.

A spent Oath, Oathbreaks, a Spark's stage, the Grudge and Bad Blood are table state now, but they are written back only once
the hero record has a field for each (VTTER-181, VTTER-186, VTTER-193; [decision 2026-12-08](../decisions/2026-12-08-write-back-v0-28.md)).
Picking the next adventure, sessions and history came with VTTER-230 (amendment below).

## Amendment 2026-12-19: token actions (VTTER-217)

`POST /games/:id/live` also takes `tokens: { action, … }`. The rules of a `tokens` property are the GameSet's
`tokens.json`, which also holds their numbers, words and tints (`data/core.json` no longer does). Unlike other changes,
the server works out the result, since a draw is random; the request still names only the action and what happened at the
table. The item gains `pot` (tokens lost into it by character, and those held apart), and views send only the bag's and
pot's counts. Its `onGain` hands out a token when a live property goes up in a `character` change (VTTER-185: a new Wound earned one in Emberreach until VTTER-369), up to the cap and while the bag has one; going down takes nothing back. A GameSet with no `tokens.json` offers none of this. Results are entered by hand until rolls happen in a Game
([decision](../decisions/2026-12-19-chips-in-the-app.md)).

## Amendment 2026-12-22: a pot of tokens (VTTER-281)

The table's pot may be a `tokens` property as well as a `count`, or there may be none; the GameSet's `character.json` and
`tokens.json` decide. A pot of tokens is the table's own value (`table`), so **every member is sent it, and only the GM may
change it**. The item's `pot` then keeps only the tokens held apart and `used`: what can be done once an adventure (`draw`,
`crewAllIn`) and has been. Ending the adventure clears both.

## Amendment 2026-12-29: tokens drawn blind and priced by colour (VTTER-369)

A request to gain a token names the gain by `id`, never a colour, and the API draws it. What a token buys may cost one of a
`colour` instead of a worth, and `total` names what all the characters hold together, which the app works out from the
`tokens` every member is already sent.

- New actions, all the GM's: `award` (a random token to a character or to the pot), `potGain`, `potSpend` and `crewAllIn`.
  As before, a request names the action, never the tokens that result. `potSpend` pays with one token of the price's colour
  or the cheapest better one, and is a 400 without.
- The GM may still correct the pot by hand (`table`), up to what the bag has of each colour.
- **A Game saved with a number** is read as tokens, the most valuable first, as far as the number and the bag go, and
  counts as already drawn. The same number gives the same tokens on every read, and the next change saves them. Nothing is
  migrated in bulk. A fight under way takes them as it takes any change made at the table.

## Amendment 2026-12-22: sessions, and moving on (VTTER-230)

The item gains `play`: `{ status, session, startedAt, played }`, where `status` is `new`, `running`, `paused` or `finished`
(`api/src/play.ts`). An item saved before reads as `running` in session 1 if it has characters, and as `new` if not.

- **The steps are routes:** `POST /games/:id/live/start|pause|resume|end|next`, each with `{ rev }` (`next` also names the
  `adventure`), the GM's alone, numbered and nudged like every change. One that doesn't fit the status is a 400. `start` and
  `resume` begin a session and run the GameSet's `session` token action, which a change may no longer ask for.
- **`next` writes the Game, then the table.** If the second write loses a race, the Game is still between adventures and the GM
  picks again. `GET /games/:id/live/next` gives the GM what follows this adventure in their own Sagas.
- **The lock is in the API** (`lockedReason`): unless a session is running, a player's change is a 403, except free dice. The
  GM may correct a paused table but not act in a fight, and may only set up the stage before the start and after the end.
- **`entered`** on a character's entry is the change number it came in at. It is part of the write-back key, so one who leaves
  and comes back in the same run is written back both times. Like `memberId`, it is never sent.
- **Fixed:** the store now keeps `throws` ([ADR 0023](0023-dice-thrown-at-the-table.md)). It dropped them before, so other
  pages never got the dice to play.

[Decision](../decisions/2026-12-22-sessions-and-pausing.md).

## Amendment 2026-12-23: running the scenes (VTTER-156)

The item's `story` also holds the scenes the GM improvised (`scenes`, each with an id `~<rev>` that no written scene can have), the
scene that has `ended` while the table is still in it, and the scenes whose end moved the counters (`counted`). A `stage` change
may carry `end: true`, which ends the current scene in the same write. A `scene` change ends it alone, or opens, rewords or
deletes an improvised one. All of it reaches the GM alone. See [the decision](../decisions/2026-12-23-running-scenes.md).

## Alternatives considered

- **Polling the REST API every second.** No new infrastructure, but a five-person table alone would use half the API's
  throttle (10 requests a second then, 50 since VTTER-279), every page would cost a Lambda call a second whether anything changed or not, and a change
  would take 0.5–1.5 seconds to show.
- **Sending the state over the socket.** One request fewer per change, but every audience rule would have to be applied per
  socket in a second place, and a mistake there leaks GM-only state. The nudge keeps one filter.
- **A Cognito token in the socket URL.** Simpler, but the token would sit in API Gateway's access logs and browser history.
- **DynamoDB Streams to trigger the nudges.** It decouples the write from the fan-out but adds a stream, a third function and
  a second or so of delay, for nothing the REST function can't do after its write.
- **Cloudflare Durable Objects** next to the app. Good at this, but it would split the backend across two clouds and two
  auth checks ([ADR 0003](0003-backend-dynamodb-lambda.md) chose one place).

## Addendum: tokens on the stage map (2026-12-19, VTTER-112)

The live item gained `places`, by map id then token id: where a token is, whether players see it, and its marks. The changes
`move`, `show` and `mark` are numbered like every other. The live view now reads the stage map (one `GetItem`, only while a
map is up) and builds each token field by field for the caller, so audiences are still filtered in the one REST read.

## Amendment 2026-12-20: fights (VTTER-36)

The state item may also hold `fight`: a fight run by the table engine in the API, written whole with the rest and
removed when it ends. Its changes are a fifth kind, `fight`, numbered and nudged like the others. Its view is filtered by
role, as point 9 of ADR 0014 asks, and the live values it changes are written to the characters and the table after every
change. See [ADR 0020](0020-fights-on-the-live-table.md).

## Amendment 2026-12-23: enemies added and removed (VTTER-305)

A place in `places` may also say that a token was taken off (`off`) or was added at the table (`add`: its type, what it is and
its number), so the saved map is never written. The change is `pieces`, for the GM alone. `limits.addedTokens` in `data/map.json` keeps
the item small. See [the decision](../decisions/2026-12-23-enemies-on-the-staged-map.md).

## Amendment 2026-12-23: a character's play numbers (VTTER-261)

Each character in the live view may carry `stats`: `{ numbers, totals }`, the numbers its GameSet's `play` layout names
(`screen.json`), worked out from the live sheet on every read as `max` is, and never stored. Every member gets them for
every character, so the docked sheet draws anyone's without their sheet. The rest of a sheet
is read on its own, without its private fields ([ADR 0025](0025-characters-at-the-table.md)), and a layout may name none of those.

## Amendment 2026-12-29: values and token actions a player may not take (VTTER-374)

A live property may say `setBy: "gm"` in `character.json`. A `character` change that sets one is then a 403 for its owner,
and so is a token action that gains one or says how a gamble came out. The GM may still do both. A property without it works as before.
What each token can do now is worked out by the API (`api/src/token-menu.ts`) and sent only to whoever may use it, each use with why it can't be done, so
the page never prices one. A use that needs a choice (which Wound) is asked for by `answers`, picked from the `ways` the API gave.
