### 2026-12-03 — GameSet versions: editions, patches and patch notes (VTTER-132)

**In short:** Versions are `edition.patch`, one locked file each, never changed. A campaign always runs its edition's latest patch from its next session, no opt-out. A patch adds and fixes but never removes, renames, retypes or narrows, and a new Property needs a default. Player-facing notes, `about` each change from `.1` on. Only the latest patch is held to the current schema; a retired edition is exempt. Editions share no definitions. Material ids are never removed.

**Decision:** Product design for GameSets. No game's rules change. This settles ADR 0014's point 5 (Games pin a
version) and makes point 11 (versions are immutable) checkable. The details are in
[schema.md](../object-model/schema.md#versions).

1. **A version is `edition.patch`**, written `<major>.<minor>.<patch>` (`0.6.0`, `0.6.1`). The edition is `0.6`, and
   players see only the edition. Each version is one file, `data/gamesets/<id>/versions/<edition>.<patch>.json`.
2. **A published version never changes.** `data/gamesets/versions.lock.json` holds each one's SHA-256, ignoring line
   endings. Whoever publishes a version (we do, in the pull request that adds the file) runs `npm run gameset -- lock`
   and commits the file and its lock entry together. `lock` never rewrites an entry. CI refuses a locked file that
   changed, a lock entry whose file is gone, and a version file with no lock entry.
3. **A campaign runs the latest patch of its edition, and patches always apply.** A campaign moves to the latest patch
   at the start of its next session. The GM and players can't opt out. The client shows that patch's notes when the
   session opens.
4. **So a patch never breaks a saved game.** It may fix values and formulas and add rows, Properties, tables and effects.
   It may not remove or rename anything a version names, retype a Property, point a `reference` or `table` Property at
   another table or group (a retype), or narrow a Property (a lower `max`, a higher `min`, fewer `options`). A Property
   it adds to a table, group or the game that already existed must have a `default`. Anything else is a new edition.
   Each patch is compared with the one before it.
5. **Patch notes.** Each version file has `notes`, a list of `{ "about"?: [ids], "text" }`, written for players in game
   terms: what changed, and how it plays now. `about` names what a note covers. The client shows an item's latest note
   when you hover it, plus notes about anything it reads, so a change to a shared formula shows on every ability that
   uses it. From `.1` on, every item a patch adds or changes needs a note about it (or about what holds it); a `.0` needs
   only one general note. An `about` id the version doesn't have is refused.
6. **Old versions.** Only the latest patch of each edition is checked against the current schema. Older patches need only
   keep their hash.
7. **Retired editions.** If a change to the checker can only be met by removing something, the edition is retired: its
   latest patch is republished as a new patch with `"retired": true`. A retired edition is exempt from the latest-patch
   check, and the app starts no new campaign on it. Running campaigns keep playing it, and the change goes into a new
   edition.
8. **Editions share no rule definitions.** Each version file is whole. A shared definition belongs to one GameSet and is
   copied into each version when it is published, never shared across editions or GameSets. That copy step comes with
   the labels' shared definitions (VTTER-132, part 2); `lock` only hashes.
9. **Material ids are never removed** from `data/materials.json`. The check refuses a removal that a locked version uses.

**Why:**
- A campaign can run for years. Pinning every patch would leave Games on old numbers and rule fixes; letting any patch
  apply would break saved characters. Editions give the line between the two.
- A patch that only adds can't strand a saved value: every old row, Property and reference still exists, and every
  new Property has a default.
- Patch notes tied to what they change let a player see why a number moved, where they meet it.
- A hash lock makes "immutable" something CI checks rather than a promise.

**Affects:** docs/object-model/schema.md, docs/object-model/README.md, docs/adr/0014 (status note), tools/importer
(src/gameset/versions.ts, cli.ts, tests), data/gamesets/versions.lock.json. Loading the latest patch at session start,
showing the notes and the hover tooltips are loader and client work, from VTTER-133 on.
