# API (`/api`) and infrastructure (`/infra`)

*Claude Code loads this file when it works with files in this folder. The rules for the whole repo are in the root
[CLAUDE.md](../CLAUDE.md).*

An AWS Lambda function (Node.js 22) behind an API Gateway HTTP API, storing characters in the DynamoDB table
`vtter-game`. Everything is in the ember-reach project, Region **us-east-2**. See
[docs/adr/0003-backend-dynamodb-lambda.md](../docs/adr/0003-backend-dynamodb-lambda.md).
The CDK app in `infra/` defines it. `.github/workflows/api.yml` deploys `EmberreachData` and `EmberreachApi` on pushes to `main`
through GitHub OIDC (role `emberreach-github-deploy`, environment `aws`).

- Commands in `api/`: `npm test`, `npm run typecheck`, `npm run dev` (local server on the real table).
  Commands in `infra/`: `npm run typecheck`, `npm run synth`, `npm run diff`, `npx cdk deploy <Stack>`.
  **Run the API test and typecheck, and the infra typecheck and synth, before you commit API or infra changes.**
- AWS access is the CLI profile `ember-reach` (`aws login --profile ember-reach`). There are no AWS keys in `.env`,
  GitHub or code, so keep it that way: CI uses OIDC and the function uses its role.
- One item per character: key `ownerId` + `id`. Sheet fields are item attributes, and lists are native DynamoDB lists and maps,
  never JSON strings. The same partition also holds the profile (`id: profile`), adventures (`id: adv#<uuid>`) and the
  player ID lookup (`ownerId: _player`) ([ADR 0005](../docs/adr/0005-profile-and-adventures.md)), plus Games (`id: game#<uuid>`
  under the GM), a member pointer per player (`id: gm#<uuid>`, which also holds that member's `heroId`) and a Game lookup (`ownerId: _game`)
  ([ADR 0006](../docs/adr/0006-games.md)), a per-GM Game-name reservation (`id: name#<normalized>`) and the shared
  sparse `gsi1` index ([ADR 0008](../docs/adr/0008-public-games-and-unique-names.md)).
  A profile with `findable: true` and a name also writes `gsi1pk: player#name` so friends can be found by name
  ([ADR 0013](../docs/adr/0013-find-players-by-name.md)). `GET /players` returns only a player ID and display name, so
  never spread an index row there either, and it is rate limited like chat.
  **`gsi1` is the table's one general-purpose index**, keyed `gsi1pk` / `gsi1sk`. A kind that needs listing
  across partitions writes its own namespaced value there (`game#public` and `player#name` today) instead of getting its own
  index: a table allows 20 GSIs and each charges write capacity on every indexed write. Items that write no
  `gsi1pk` are absent from it and cost nothing. Widening its projection costs every indexed write, so don't.
  **Every Game read goes through the caller's member pointer**, so keep it that way and
  never return Cognito ids. `GET /games/public` is the one Game read with no membership check, so build its rows
  field by field and never spread an index row: a GSI row carries `ownerId`, the GM's Cognito `sub`. For the same
  reason its page cursor holds **only** `updatedAt`; a GSI `LastEvaluatedKey` would publish that `sub`.
  Game names are unique **per GM**, not globally (a campaign can run for years), and a clash is a 409.
  **Friends** are one item per side (`id: friend#<other sub>`, `kind: friend`, `status` incoming / outgoing / accepted),
  each in its own player's partition ([ADR 0009](../docs/adr/0009-friends.md)). **Reading a friend's adventure needs both
  sides `accepted`**, and every refusal there is the same 404. The adventure record carries its owner's `sub`, so strip
  `ownerId` before it leaves, and build friend rows field by field (player ID and display name only, plus `unread`, `unreadCount`, `last` (mutual friends only, VTTER-342), `online` and `game`).
  **Chat** messages live in a pair partition (`ownerId: chat#<lowSub>#<highSub>`, `id: msg#<ISO>#<hex>`, `kind: message`,
  `ttl`), and the markers (`lastMessageAt`, `lastReadAt`, `unreadCount`, `lastMessageId`) sit on each side's `friend#` item, **never the text, which must expire**
  ([ADR 0010](../docs/adr/0010-friend-chat.md)). **Check `areFriends` before every chat call**, return the same 404 for every
  refusal, and never return `from` or the partition key: a message leaves only as `{ id, mine, text, createdAt }`.
  Chat items and rate-limit counters carry a `ttl` (epoch seconds) that the table expires.
  **Presence** is one item per player (`id: presence#current`, `kind: presence`, `gameId`, `seenAt`), written only by that
  player's own heartbeat ([ADR 0012](../docs/adr/0012-presence.md)). **Show it only for mutual friends**: `mutualWith` reads THEIR
  side of each friendship too, so someone who removed you never shows. Name a friend's Game only if the caller is a member
  of it. There is no TTL: a stale `seenAt` reads as offline.
  **Problem reports** (VTTER-336, [decision](../docs/decisions/2026-12-27-problem-reports.md)) are in a partition of their own (`ownerId: _report`,
  `id: report#<ISO>#<hex>`, `kind: report`, `ttl`), written by `POST /reports` field by field with the sender's player ID, never their `sub`. **No route may
  return one**: the owners read them with `npm run reports`. The hourly count is a `ratelimit#<sub>` item, like chat's.
  **The live table** (VTTER-87, [ADR 0017](../docs/adr/0017-live-shared-table.md)) is one item per Game in the GM's partition
  (`id: live#<gameId>`, `kind: live`, `rev`, `table`, `stage`, `heroes` by character id), written whole with a condition on `rev`, so a
  change from an older number is a 409 and writes nothing. **What a character's live state and `table` hold is the Game's
  GameSet's** (`live` and `table` in `data/gamesets/<id>/character.json`, read by `api/src/live-props.ts` with a fixed set of
  property types): shared live code and the page name no game's stats (`api/test/live-agnostic.test.ts`,
  `app/src/engine/live-agnostic.test.ts`). A Game records its `gameSet`, fixed once made, and its `settings` (VTTER-220: the GM's picks from the GameSet's `gameSettings`; read them through `settingValues`, and a change to one without `anyTime` is a 409 while a fight is under way). Only `/games/:id/live` reads or changes it, through the member
  pointer; a character's owner or the GM sets that character (and takes its token actions), but **a value the GameSet marks `setBy: "gm"` is a 403 for its owner** (VTTER-374; `token-menu.ts` says what each token can do), only the GM sets the table's values (Dread, which every member sees), takes the pot's actions (`GM_ACTIONS` in `tokens.ts`) and sets the stage (VTTER-222: the current scene and
  the map on it; only the GM's view names the scene), and a request names values, never a result.
  `POST /games/:id/live/end` (GM only, VTTER-229) writes each character back as changes, once per `<gameId>#<runId>` key kept on
  the character (`writeBacks`, never sent), and so does a member leaving; an entry's `memberId` (a Cognito id), `start` and `entered` never leave the API.
  **Where the adventure is** (VTTER-230) is the item's `play` (`api/src/play.ts`): the GM's steps are `/live/start|pause|resume|end|next`,
  and `lockedReason` refuses every other change outside a session, so **a new change kind must be placed there**. A new field on the
  live item must also be written and read in `live-store.ts`, or it is lost without an error.
  Each character's `stats` there (VTTER-261) are the numbers the GameSet's `play` layout names, worked out here. It may name no private field.
  **The table log** (VTTER-88, [ADR 0010](../docs/adr/0010-friend-chat.md)) is one item per entry (`ownerId: table#<gmId>#<gameId>`,
  `id: log#<ISO>#<hex>`, `kind: log`, `ttl`): members' messages and what `/games/:id/live` changed. `/games/:id/log` goes
  through the member pointer; only the GM hides a message, and its text then reaches only the GM. **Every member reads an
  event, so it never names a scene or anything GM-only**, except one stored as `gmOnly` (the GM's own dice), which the route
  sends to the GM alone. An entry leaves only through `toLogView`, never its `from`. A
  GameSet words what a rising value logs with `logGain` on a live property. A failed log write never fails the change.
  **Tokens** on the stage map (VTTER-112) are the item's `places`, by map id (`api/src/live-pieces.ts`, shared movement
  and range in `app/src/engine/pieces.ts`, which the API imports, so `api.yml` watches `app/src/engine`). A player moves
  only their own character within Speed, over ground they may enter (`moves`, which the page marks too, VTTER-304), and **is never sent an Entity the GM hasn't shown**, nor a link to one; the
  table's `lastChange` and log never name a token that isn't a character.
  Enemies the GM adds to or takes off the staged map (VTTER-305) are in `places` too (`add`, `off`), never in the saved map; only the GM's view has `enemies`.
  **Doors** (VTTER-209) are the item's `doors`, by map id then map object id (`api/src/doors.ts`, shared parts in `app/src/engine/doors.ts`). Read the staged map through
  `playedMap`, never as saved, or movement and what a player sees ignore them. A door a player hasn't found is refused in the words of one that isn't there.
  **Walls** an action raised (VTTER-372, `api/src/walls.ts`, shared parts in `app/src/engine/walls.ts`) are the item's `walls`, by map id, the same for every member. Pass them to `obstacles`
  wherever a player's move or a move by a rule is checked, and clear them wherever `places` and `doors` are. Never refuse one for who stands there: it may be a hidden foe.
  **Dice thrown freely** (VTTER-266, `api/src/free-throws.ts`) are rolled here; a request says only which dice. The item's `throws` holds
  Cognito ids (`by`) and the GM's unseen dice, so it is sent only through `throwsView`.
  **Checks** (VTTER-228, `api/src/table-checks.ts`, [decision](../docs/decisions/2026-12-15-hidden-checks.md)) are the item's `checks`: the GM calls,
  a player rolls, and the dice are rolled here. **A player is never sent a difficulty's name or a check's label or kind, a DC only when
  `showsTargets` was on as it was rolled, and no degree of a `secret` one** ([decision](../docs/decisions/2026-12-24-roll-results.md)).
  A stored check leaves only through `checksView`, a roll's card only through `cardView` (`open` and `targetOpen` on each result say what players may read, fixed when it was rolled), and a line that
  would tell goes in `gmEvents` with `lastChange` left as it was. The live view calls them `calls`. What a check does is the GameSet's (`table` in its `roller.json`).
  **Whose dice roll by themselves** (VTTER-347, [decision](../docs/decisions/2026-12-27-call-a-check.md)) are the item's `autoRoll`, Cognito ids: the call rolls for those at the
  table in the same write, and the view tells a member only their own choice, never the GM. A lock's check (`doors.ts`) never rolls by itself.
  **The story** (VTTER-232, `api/src/story.ts`) is the item's `story`: attitudes, allies, the adventure's counters and the rest on offer. It leaves only through
  `storyView` and `peopleAttitude`: **a player is never sent `cast`, `counters`, or an attitude the GM hasn't revealed**, and what they would give away goes in `gmEvents`.
  What a rest or roll does is the GameSet's (`rests`, `rolls` in its `adventure.json`), run on one character by `app/src/engine/gameset/between.ts`; its dice are rolled here.
  **Running the scenes** (VTTER-156, `api/src/scenes.ts`, [decision](../docs/decisions/2026-12-23-running-scenes.md)): improvised scenes (`~<rev>`), which scene has ended and which moved
  the counters are in `story` too. **They reach the GM alone**, through `scenesView`. Never check a scene id against the adventure only: the table may be in an improvised one.
  **An adventure's prompts** (VTTER-231, `api/src/prompts.ts`, [decision](../docs/decisions/2026-12-23-adventure-prompts.md)) are worked out on each read. They leave only through `promptsView`:
  **a player is sent only one written `to` everyone or to their own character**. A prompt's `mark` goes on a character's token for all to see.
  **`live-store.ts` writes each part of the state by name**: a new part of `LiveState` needs a line in both `get` and `save`, or it is lost.
  **A fight** (VTTER-36, [ADR 0020](../docs/adr/0020-fights-on-the-live-table.md)) is the live item's `fight`, run by the
  table engine in `api/src/fight.ts` with dice rolled there, never sent. **A player never gets a foe's sleeved card, or its hand unless the GameSet opens it (`openSides`), a foe's
  GM-only values, a target number or margin, or anyone else's question**: `fightView` builds each member's view field by
  field, and the table log gets the same lines. A foe's or the GM's dice are the GM's alone until a `share` request shows them (VTTER-234). A roll someone throws by hand (`byHand`, VTTER-301) waits for `throw`; `hand.id` is a Cognito id too. `owners` and a waiting request's `by` are Cognito ids, so they never
  leave the API. `fight-tokens.ts` joins fighters to the stage's tokens (VTTER-262): **a player is never sent a join to a token the GM hasn't shown**. The same joins mark a token whose fighter is out of play (`markFightTokens`, VTTER-306), and while a fight is on that mark is the fight's alone to set. After every fight change its mirrored values are written to the characters and the table.
  **An action is held to its range here, for the GM too** (VTTER-240): `fieldFor` gives the engine only the tokens this member may see, so no offer or refusal tells of a hidden one.
  **How far a token goes** in one Move follows the fight too (`stridesInFight`, VTTER-359), so read a piece's `speed` from `stagePieces`, never the sheet.
  **Adding to a fight** (VTTER-353, [decision](../docs/decisions/2026-12-27-add-to-a-fight.md)): `enter` and `leave` are the GM's. Who may be added leaves only through `joiningView`, to the GM.
  **A fight runs itself** (VTTER-360, [decision](../docs/decisions/2026-12-28-combat-runs-itself.md)) after any change, in the same write: `runOn`, then `closeFight`. `autoDraw` is Cognito ids, like `autoRoll`,
  and a member is told only their own. `ended` holds the GM's dice too, so it leaves only through `fightEndView`.
  **Undo in a fight** (VTTER-337, `api/src/undo.ts`, [decision](../docs/decisions/2026-12-27-undo-in-a-fight.md)) is the item's `undo`: the steps back from each change, found by comparing
  the state before and after. **It holds foes' cards and hidden tokens, so it leaves only through `undoView`, to the GM.** A new part of `LiveState` that a fight can change goes in its `PARTS`.
  A change that must not be undone calls `forgetUndo`.
  A **WebSocket API** (its own function, `api/src/live-lambda.ts`) only nudges: **never send game state over the socket**,
  so audiences stay filtered in the one REST read. A socket opens with a single-use ticket (`ownerId: _ticket`, `kind: ticket`)
  that only a member can get, never a Cognito token in a URL. Socket records are `conn#<gameId>` / `<connectionId>`
  (`kind: connection`) plus a `_conn` lookup (`kind: connection-lookup`), all with a `ttl`. A failed nudge never fails the change.
  **Sagas** are one item per Saga under the author (`id: saga#<uuid>`, `kind: saga`, adventure references as a native
  list, no `gsi1`, [ADR 0018](../docs/adr/0018-sagas.md)). A read resolves the author's own adventures with **one
  `BatchGetItem`**, and a save checks only the newly added ones, so a deleted adventure stays as a missing row and never
  stops a save. `GET /sagas?shelf=1` (VTTER-319) gives the author all of them that way with each `mythosId`, never a friend. A friend's view sends an unshared or deleted adventure as `{ hidden: true }`, never its id or title.
  **Mythoi** are one item per Mythos under the author (`id: mythos#<uuid>`, `kind: mythos`, entries as a native list, no
  `gsi1`, [ADR 0019](../docs/adr/0019-mythos.md)). **An entry's `gmNotes` leave the API only in the author's own view**:
  `friendMythosView` builds a friend's view field by field without them, so never spread an entry there. A Saga's
  `mythosId` is checked (own, same GameSet) only when it changes, so a deleted Mythos reads as `missing` and never stops a
  save. A friend gets a Saga's `mythosId` only when that Mythos is itself `friends`; otherwise `null`. `GET /mythos?shelf=1` and
  `GET /mythos/friends` (VTTER-341, `mythos-shelf.ts`) add the Sagas set in each; the friends one drops every Mythos, Saga and
  adventure that isn't `friends` before it counts, and never mentions maps.
  **Maps** are one item per map under the author (`id: map#<uuid>`, `kind: map`, objects as a native list), plus one
  counter per author (`id: count#map`, `kind: count`) that enforces `data/map.json` `limits.mapsPerUser`
  ([ADR 0011](../docs/adr/0011-layered-map-objects.md), VTTER-74). The counter only increments while below the cap,
  is bumped **before** a create and dropped **after** a delete, and a save that hits the cap recounts the real maps, so
  it can only drift high and then repairs itself. `parseMap` rebuilds every object field by field against
  `data/map.json` and the map's GameSet: never store a spread of the request. A map's `gameSet` never changes, and it goes
  on the stage only in a Game, or a scene, of that GameSet. A new GameSet with a `map.json` needs no code (VTTER-141). A map's `unit` and `scale` (VTTER-273) are checked against its GameSet's `units`, and kept when a save leaves them out. A map's `mythosId` (VTTER-340) is checked like a Saga's, kept when a save leaves it out, and never sent to a player; `GET /maps?uses=1` adds the adventures that show each map, which reads every adventure's scenes. **A player never receives a map unfiltered:** any route that
  serves a map to someone other than its author goes through `playerViewOfMap` (no GM-only objects or what sits on
  them, no Hidden objects, no Entity that can fight, nothing of a type its GameSet lacks, no `note`; Wildlife stays, VTTER-207). Today that route is `GET /games/:id/stage/map`
  (VTTER-222): the map on the stage, read through the member pointer from the GM's partition, whole for the GM only. A
  scene's stage map is one of the author's own or a built-in; deleting a map a scene uses is a 409.
  **Built-in maps** (VTTER-225) are `data/maps/*.json`, read through `api/src/built-in-map.ts`. A map id that isn't a UUID is one of
  these. `GET /maps` lists names and sizes only, `PUT /maps/:id` with `{ copyOf }` copies one, and one goes on the stage only
  with a scene that uses it: **no other route may send one**. The app imports `adventure.ts` and `migrate.ts`, so never import
  `built-in-map.ts` or `built-in.ts` from those.
  **Every item is keyed `<kind>#<id>` and carries a `kind` attribute** — characters included since VTTER-98.
  Give any new kind both, so it can be listed with `begins_with` and no query ever needs a `FilterExpression`
  over the whole partition. The prefix is storage only: strip it on the way out, as `toCharacter`/`toAdventure` do,
  because the app, member pointers (`heroId`) and S3 portrait keys all use the bare UUID. Adventures are private to their owner:
  the API accepts only the visibilities in `data/adventure.json` `liveVisibilities`. The player ID is public, and the Cognito
  `sub` never leaves the API. A character's allowed values come from its GameSet's `sheet.json`, which points at `/data`. Single-character reads are
  strongly consistent (a read right after a save or delete must be fresh), so keep `ConsistentRead`.
- Portraits are in a private S3 bucket (stack `EmberreachData`), reached only through signed URLs that `/characters/:id/portrait`
  hands to the character's owner ([ADR 0003](../docs/adr/0003-backend-dynamodb-lambda.md)). Never make the bucket public or return
  an object key.
  **An NPC's or foe's portrait** (VTTER-224, [ADR 0022](../docs/adr/0022-npc-and-foe-portraits.md)) is under a one-way key (`cast-portrait.ts`),
  because a signed link shows its key to the table: never build one from a plain id. `GET /games/:id/portraits` gives a player only those of
  shown tokens, fighters, shown scene NPCs (`stage.npcs`) and those met in earlier scenes (`stage.met`, VTTER-350), keyed by the live view's own ids.
  **An adventure's scene images** (VTTER-223, [ADR 0024](../docs/adr/0024-scene-images.md)) are the same way under `scene/`. The record's `images` changes only through
  `/adventures/:id/images`, never by a save. The stage's `slides` go only to the GM: a player learns of an image, and gets its link from
  `GET /games/:id/stage/image`, only while the GM shows it, never how many there are.
  **A character at a table** (VTTER-233, [ADR 0025](../docs/adr/0025-characters-at-the-table.md)) is read by every member through `sharedSheet`, which keeps a field the
  GameSet marks private for its owner. Its portrait goes out as the image itself: a signed link would show the owner's `sub`. A read of the table for the GM
  takes its viewer from `viewerOf`, so `?as=player` answers as a player's.
- The function's role gets only the DynamoDB and S3 actions `api/src/store.ts`, `api/src/game-store.ts`, `api/src/live-store.ts` and `api/src/portrait-store.ts` use, plus `execute-api:ManageConnections` on the live stage; the live function gets only `GetItem`, `UpdateItem` and `DeleteItem`. **Read a list of keys with `BatchGetItem`, never a `GetItem` per row**, and cap the batch at 100 keys. If you add a call, add its action in
  `infra/lib/api-stack.ts`.
- Sign-in is Cognito (stack `EmberreachAuth`, [ADR 0004](../docs/adr/0004-auth-cognito.md)): OAuth 2.0 code + PKCE from the app,
  and the API verifies the access token (`api/src/auth.ts`) and uses its `sub` as `ownerId`. Never trust an owner id from the
  request. Keep the app client public (no secret), and keep `/health` and CORS preflights unauthenticated.
- Keep only test data in the table and test users in the pool, and clean up anything you create when testing.
- On Windows, run Vitest from a path that starts with an uppercase drive letter (`C:\…`). A lowercase `c:\…`
  working directory makes every test file that imports a local module fail with
  "Cannot read properties of undefined (reading 'config')". CI (Linux) isn't affected.
