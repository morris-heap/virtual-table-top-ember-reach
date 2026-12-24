# ADR 0019: Mythos

- **Status:** Accepted (2026-12-18)
- **Jira:** VTTER-239. Builds on [ADR 0018](0018-sagas.md) (Sagas), [ADR 0005](0005-profile-and-adventures.md)
  (private until shared) and [ADR 0009](0009-friends.md) (reading what a friend shared).
  Decision: [Mythos](../decisions/2026-12-18-mythos.md).

## Context

A Saga strings adventures into one long story, but nothing holds the world those stories share. ADR 0018 left
"a Mythos (the world a Saga is set in)" to a later story, with an optional link from the Saga. A world's lore has two
audiences: what players may read, and the secrets only its author should see.

## Decision

- **One item per Mythos under its author:** `(ownerId, mythos#<uuid>)`, `kind: mythos`, with `title`, `summary`,
  `gameSet`, `visibility`, `entries`, `createdAt` and `updatedAt`. `entries` is a native list of
  `{ id, type, name, text, gmNotes }`. An entry's `id` is a slug unique in the Mythos, and `type` is one of
  `data/mythos.json` `entryTypes`. **No `gsi1` entry**: a Mythos is never listed across partitions.
- **Routes:** `GET /mythos` (summaries with `entryCount`, newest first), `GET | PUT | DELETE /mythos/:uuid`, and
  read-only `GET /friends/:playerId/mythos` and `GET /friends/:playerId/mythos/:uuid`. All keyed by the caller's own
  `sub`. The `gameSet` never changes after the Mythos is made.
- **What is set in a Mythos is worked out on read** (VTTER-341), never stored on it. `GET /mythos?shelf=1` (which also counts, as `loose`, your Sagas in no Mythos and adventures in no Saga, and names your own Sagas' adventures, for Home, VTTER-320) adds each one's Sagas (id, title and
  their adventures' levels), its adventure and map counts, and the id of its newest map. It costs three Queries and one `BatchGetItem`, so
  only the Mythos tab asks. `GET /mythos/friends` gives every Mythos the caller's friends shared in one request: friends both sides accepted,
  one Query for each, and more only for a friend who shared one. `friendShelf` drops private Mythoi, Sagas and adventures before it counts.
- **GM notes are stripped by the API.** Only the author's own view (`mythosView`) carries `gmNotes`. A friend's view
  (`friendMythosView`) is built field by field without them, and the list carries no entries at all.
- **A Saga names its Mythos:** `mythosId`, a UUID or `null`. A Saga stored before this has no attribute, and the store
  reads it as `null`. A save checks the Mythos **only when `mythosId` changes** to a non-null value: it must exist under
  the author and share the Saga's GameSet. So a Mythos deleted after it was picked never stops the Saga saving.
- **A map may name its Mythos too** (VTTER-340): `mythosId` on the `map#` item, under the same rule. A save that leaves it
  out keeps the stored one, and `playerViewOfMap` drops it.
- **A Saga is read with its world named.** When `mythosId` is set, the API reads that one Mythos's `id`, `title`,
  `gameSet` and `visibility` (a projected `BatchGetItem` of one key, the same helper Sagas use, never the entries). The
  author's view gets `mythos: { id, title }`, `{ id, missing: true }` once deleted, or `null`. A friend's view of a
  shared Saga gets `mythosId` and `mythos` only when that Mythos is itself `friends`; otherwise both are `null`, so
  sharing a Saga never leaks an unshared world's id or title. A Saga with no Mythos costs no extra read.
- **Visibility** comes from `data/mythos.json` `liveVisibilities`: `private` and `friends`; `public` is refused. A
  friend's routes need both sides of the friendship accepted and answer the same 404 for every refusal.
- **The app** keeps the logic in pure helpers (`app/src/engine/mythos.ts`): entry ids made once from the type, grouping
  and filtering by type in `entryTypes` order, and the checks before saving. The Saga editor's Mythos picker offers the
  author's Mythoi in the Saga's GameSet, and says "Mythos no longer available" for a deleted one.
- **No new IAM action:** `GetItem`, `BatchGetItem`, `Query`, `UpdateItem` and `DeleteItem` are already granted.
  `Deps.mythos` is optional in the handler, as `sagas` is; without it the Mythos routes answer 503 and a Saga's world
  reads as missing.

## Consequences

- A Mythos is authoring only, like a Saga. Showing a world's text to players inside a Game is a later story, and it can
  reuse `friendMythosView`'s shape because that already excludes GM notes.
- Entry ids are stable slugs, so a later link to one entry (from a scene or a map) can survive a rename.
- A built-in Emberreach Mythos would come from `docs/lore/primer.md` and VTTER-16, not from this story.
