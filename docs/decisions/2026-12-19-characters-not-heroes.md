### 2026-12-19 — Characters, not heroes, in code, the API and the app (VTTER-253)

**In short:** Rules unchanged. A character is a sheet; a player is a person in a Game who isn't the GM. Nothing people read in the app says hero, in any GameSet; code, API paths, fields and errors say character, and a GameSet's `hero.json` is `character.json`. Stored names stay (`hero#<id>`, `kind: hero`, `heroId`, the live item's `heroes`, the browser's `heroes.v1`), known only to the storage files, with no migration. `/heroes` addresses still work. Rules, adventure, foe and NPC text is a separate ticket. `tools/gameset-guard/hero.test.mjs` checks it.

**Decision:** A naming change. No game's rules change, so no rules version moves.

1. A **character** is a character sheet: the record a person owns and brings to a Game. A **player** is a person playing
   in a Game who isn't the GM. Characters aren't always heroes, so nothing people read in the app says "hero", in any
   GameSet.
2. Code, API paths, request and response fields, and errors say character: `/games/:id/character`, `characterId`,
   `characters`, `characterCount`, and the live table's `character` change. A GameSet's `hero.json` is now `character.json`.
3. **Stored names stay as they are**, and only the storage files know them: the key `hero#<id>`, `kind: hero`, a member
   pointer's `heroId`, the live item's `heroes` map, and the browser's own copy (`heroes.v1`, each entry's `hero`).
   Nothing is migrated.
4. The old `/heroes` addresses in the app still open the Characters pages.
5. The rules, adventure, foe and NPC text still says hero. That is a separate ticket. Older decision entries and
   finished Jira items keep the old name, as a record.

**Why:**
- The user chose the terms. A Fissionbreak pilot, or a villain someone plays, isn't a hero (VTTER-249, GameSets, not code).
- A DynamoDB key can't be renamed in place, so renaming the stored names would mean copying every character. Keeping them
  follows the 2026-11-29 *Surface* decision, which kept `space`. The browser's copy may hold a save not sent yet.

**Affects:** api/, app/, data/gamesets/emberreach/ (`character.json`, and interface text in `about.json`,
`adventure.json` and `screen.json`), tools/gameset-guard/ (`hero.test.mjs` fails if the word comes back), CLAUDE.md,
ADRs 0005, 0006, 0008 and 0017.
