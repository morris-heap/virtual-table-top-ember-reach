# ADR 0018: Sagas

- **Status:** Accepted (2026-12-18)
- **Jira:** VTTER-236. Builds on [ADR 0005](0005-profile-and-adventures.md) (adventures, private until shared),
  [ADR 0006](0006-games.md) (`AdventureRef`) and [ADR 0009](0009-friends.md) (reading what a friend shared).
  Decision: [Sagas](../decisions/2026-12-18-sagas.md).

## Context

An author can write adventures, and a Game plays one at a time and can move on to the next (VTTER-230). Nothing groups
adventures into one long story, and nothing shows a GM which adventure suits the party's level next. The adventure already
stores a recommended level range (`levelMin`, `levelMax`).

## Decision

- **One item per Saga under its author:** `(ownerId, saga#<uuid>)`, `kind: saga`, with `title`, `summary`, `gameSet`,
  `visibility`, `adventures`, `createdAt` and `updatedAt`. `adventures` is a native list of `{ source: builtin | own, id }`,
  the same `AdventureRef` a Game uses, parsed by the same checker (`parseAdventureRef` in `api/src/game.ts`), so an old
  built-in id becomes its new one. No duplicates, at most `limits.maxAdventures` (`data/saga.json`). **No `gsi1` entry**:
  a Saga is never listed across partitions.
- **References, never copies.** One adventure can be in many Sagas, and editing it changes every one.
- **Routes:** `GET /sagas` (summaries, newest first), `GET | PUT | DELETE /sagas/:uuid`, and read-only
  `GET /friends/:playerId/sagas` and `GET /friends/:playerId/sagas/:uuid`. All keyed by the caller's own `sub`, like
  adventures.
- **The Sagas tab asks once** (VTTER-319): `GET /sagas?shelf=1` gives every Saga with its adventures resolved and its `mythosId`, and the author's Mythoi to
  group them by. Two Queries and one `BatchGetItem`. Neither the plain list nor a friend's says which Mythos a Saga is in.
- **A Saga is read with its adventures resolved.** The API reads the author's own adventures in the Saga with **one
  `BatchGetItem`** (projection: the summary fields and `gameSet`), so each row shows its title and level range. Built-ins
  come from `api/src/built-in.ts`. An own adventure that no longer exists comes back as `{ source, id, missing: true }`.
- **A save checks only what it adds.** It compares the new list with the stored one and reads only the own adventures
  that are new, in one batch: each must exist under the author and be in the Saga's GameSet (an adventure that stores no
  GameSet is the default one's, as every built-in is). One deleted after it was added stays, so deleting an adventure
  never stops a Saga saving. The Saga's `gameSet` never changes, as for maps.
- **Visibility** comes from `data/saga.json` `liveVisibilities`: `private` and `friends`; `public` is refused.
- **A friend's view** needs both sides of the friendship accepted, answers the same 404 for every refusal, and serves
  only `friends` Sagas. Each own adventure appears only if it exists **and** is itself `friends`; anything else is
  `{ hidden: true }`, with no id or title, so sharing a Saga never leaks an unshared adventure's name. Every view is built
  field by field and never carries `ownerId`.
- **The app** keeps the warnings in pure helpers (`app/src/engine/saga.ts`): "Any level" for an adventure whose range is
  the whole `data/character.json` `levels`, a drop in level, and the author's adventures friends can't open. None blocks
  saving. Sort by level is stable and puts "Any level" and missing rows at the end.
- **No new IAM action:** the function already has `GetItem`, `BatchGetItem`, `Query`, `UpdateItem` and `DeleteItem`.
  `Deps.sagas` is optional in the handler, as `live` is; without it the routes answer 503.

## Consequences

- A Saga is authoring only. Who played it, and how far, belongs to the Game; a Game may later offer a Saga's next
  adventure (VTTER-230).
- Friends' adventures can't be added yet. Adding them would need the existence check to read another partition and to
  respect that friend's sharing, and the Saga's own friend view would then show a third party's adventure.
- A Mythos (the world a Saga is set in) is a later story, which will add an optional link from a Saga.
