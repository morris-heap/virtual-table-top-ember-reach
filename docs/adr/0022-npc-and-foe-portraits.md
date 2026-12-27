# ADR 0022: NPC and foe portraits

- **Status:** Accepted (2026-12-22)
- **Jira:** VTTER-224. Builds on [ADR 0003](0003-backend-dynamodb-lambda.md) (character portraits),
  [ADR 0017](0017-live-shared-table.md) (the live table) and [ADR 0020](0020-fights-on-the-live-table.md) (fights).

## Context

A character's portrait is stored at `<ownerId>/<characterId>` and only its owner is ever sent a signed link to it. An NPC's or foe's
portrait is uploaded by the author but seen by the whole table. A signed link shows the object's key to whoever holds it,
so that key would tell every player the GM's Cognito id, and an entry's id (`the-traitor`) could give a secret away.

## Decision

- **Same private bucket, a one-way key:** `cast/<digest>/<digest>`, SHA-256 of the author's `sub` and the adventure's id, then
  of those with the list (`npcs` or `enemies`) and the entry's id (`api/src/cast-portrait.ts`). The `sub` comes from the token,
  or from the Game's GM. Both ids are random, so a digest can't be worked back.
- **The author's routes:** `GET /adventures/:id/portraits` returns signed links keyed `<list>/<id>`. `POST` and `DELETE` on
  `/adventures/:id/portraits/:list/:entryId` sign an upload for one type and size, and remove one. The adventure is read under
  the caller's own id and the entry must be in it, so everything else is a 404.
- **The table's route:** `GET /games/:id/portraits`, through the member pointer, returns `pieces`, `fighters` and `people`, keyed by
  the ids the member's live view already uses. It is worked out from the live state on every read, by the same functions that
  build that view.
- **Not in the live view itself.** Signed links differ on every read, so they would reload every image on every change, and
  each read would list the bucket. The page asks again only when who is in view changes, or when a link has run out.
- **The NPCs shown are `stage.npcs`** on the live item, by the adventure's ids. The live change is `person`, for the GM alone. The live view's `people` gives a
  player a name and a `key` (a digest of the run and the id), and the GM the id too.
- **NPCs met earlier** (VTTER-350, 2026-12-27): when the table leaves a scene, `stage.npcs` joins `stage.met`, which goes when the adventure ends.
  `people` then holds them too, marked `away`. A player is sent `away` even for one the new scene lists, until the GM shows them there.
- **Built-ins:** an entry in `data/adventures/<id>.json` may have `"portrait": "<file>"`, a file in
  `app/public/portraits/<id>/`. A test fails when the file is missing.

## Consequences

- No new item kind, index, bucket or IAM action: the function may already put, get, delete and list in this bucket.
- A link already handed out works until it runs out (5 minutes), even after the GM hides someone.
- An author names a token's foe or NPC on the map by its id or its name. A token that names nobody shows initials.
- A friend who reads a shared adventure doesn't get its portraits yet.
