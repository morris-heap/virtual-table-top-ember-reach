# CLAUDE.md — instructions for AI coding agents

This file is the **single source of agent instructions** for this repo.
Claude Code reads it automatically. Other agents are pointed here by `AGENTS.md`.
**Put every rule here**, so the instructions stay in one place.

## Project

**Emberreach** (working title) is an original fantasy tabletop RPG in the classic dungeon-crawl
structure: a GM, 3–5 players, d20 Tests, ancestries, callings (classes), and levels 1–10. It is also the first **GameSet**: the app is being made universal, so it can run other games that we
define as GameSets (VTTER-130). The second is **Fissionbreak**, an original mech battle game.
The repo holds the game design (Markdown), a companion web app (`/app`, Cloudflare) and its API
(`/api`, an AWS Lambda function on DynamoDB, deployed with CDK from `/infra`). The rules files stay the source of truth for the code.

## Read before changing anything

The game's established rules live in these files. **They are the source of truth.** Read the
relevant ones before answering design questions or making edits:

| File | Contains |
|---|---|
| [README.md](README.md) | Pitch, design pillars, roadmap |
| [docs/decisions.md](docs/decisions.md) | **Locked design decisions.** Don't contradict these without the user's approval |
| [rules/core-rules.md](rules/core-rules.md) | Core mechanics: Tests, characters, callings, magic, the Ember deck and combat, chips (Heat), combos, Clashes, gear, Oaths, advancement, Sparks, open questions. **`/data`, the app, the sheet and the pages directly in `playtest/` still follow v0.9** until the stories under VTTER-170 land |
| [rules/sparks.md](rules/sparks.md) | Spark Catalogue: how to build a Spark, Threadweave in full, and the provisional Sparks |
| [docs/lore/primer.md](docs/lore/primer.md) | The world: flavor and setting, not mechanics. The core rules win where they differ. [bestiary-renames.md](docs/lore/bestiary-renames.md) lists the foes' lore names, tags and the one broken rule each is written around |
| [rules/gm-guide.md](rules/gm-guide.md) | Foe stat blocks, encounter budgets, starter adventure |
| [rules/fissionbreak.md](rules/fissionbreak.md) | Fissionbreak rules (v0.2 draft). Separate from Emberreach's |
| [docs/object-model/](docs/object-model/README.md) | The universal object model (VTTER-130): GameSet, Property, PropertyTable, Adventure, Scenario and the rest, rules as tables ([effects](docs/object-model/effects.md)), the GameSet file [schema](docs/object-model/schema.md) and versions, and paper tests. Keep in step with the *Emberreach VTT Design* whiteboard in Confluence |
| [sheets/character-sheet.md](sheets/character-sheet.md) | Character sheet template (must match the rules) |
| [playtest/v0.32/](playtest/v0.32/README.md) | The paper playtest packet in use (VTTER-174): quickstart, nine pre-made heroes with Sparks, *The Pocketwarden* ready to run, GM cheat sheet, session log and feedback form. Written for core rules v0.33 and GM guide v0.10 (VTTER-206, VTTER-180), in the Storyteller GM style. Must match the rules; nothing checks it automatically |
| [playtest/](playtest/README.md) | Index of the packets. The older v0.9 packet was removed (VTTER-177). `data/pregens.json` holds the v0.32 heroes, and `app/src/engine/pregens.test.ts` checks them against the packet and the rules engine |
| [data/](data/) | Machine-readable game numbers used by the app and API (`core.json`, `character.json`, `creation.json`, `adventure.json`, `game.json`, `friends.json`, `chat.json`, `map.json`, `materials.json`, `saga.json`, `mythos.json`, the playtest heroes in `pregens.json`, and `foe-renames.json`, which translates saved foes renamed in v0.30), Fissionbreak's numbers (`fissionbreak.json`), each GameSet's map rules in `data/gamesets/<id>/map.json` (gathered with its `character.json`, `adventure.json`, `sheet.json`, `screen.json`, `roller.json`, `about.json`, `library.json`, `migrations.json`, `turns.json` and `tokens.json` into the generated `data/gamesets/shipped.json`), the product's own settings (`app.json`) and published versions in `data/gamesets/<id>/versions/`, and the built-in adventures in `data/adventures/` (gathered into the generated `data/gamesets/built-ins.json`, for the API only). Must match the rules files |
| [docs/adr/](docs/adr/) | Architecture decisions: [0001](docs/adr/0001-companion-app-stack.md) app stack, [0003](docs/adr/0003-backend-dynamodb-lambda.md) backend (replaced [0002](docs/adr/0002-backend-postgres.md)), [0004](docs/adr/0004-auth-cognito.md) sign-in, [0005](docs/adr/0005-profile-and-adventures.md) profile, player ID and private adventures, [0006](docs/adr/0006-games.md) Games, [0007](docs/adr/0007-3d-dice-tray.md) 3D dice tray, [0008](docs/adr/0008-public-games-and-unique-names.md) browsing public Games and unique Game names, [0009](docs/adr/0009-friends.md) friends list, [0010](docs/adr/0010-friend-chat.md) chat between friends, [0011](docs/adr/0011-layered-map-objects.md) layered map objects, GM-only data and fog of war, [0012](docs/adr/0012-presence.md) who is online, [0014](docs/adr/0014-gamesets-and-property-tables.md) GameSets and property tables, [0015](docs/adr/0015-rule-format-spike.md) results of the rule format spike (proposed), [0016](docs/adr/0016-stored-map-shapes.md) map objects drawn from stored shapes, [0017](docs/adr/0017-live-shared-table.md) the live shared table, [0018](docs/adr/0018-sagas.md) Sagas, [0019](docs/adr/0019-mythos.md) Mythos, [0020](docs/adr/0020-fights-on-the-live-table.md) fights on the live table |
| [docs/map-model/](docs/map-model/README.md) | The layered map object model (VTTER-86): vision, glossary, property catalog, data model, paper tests, inventory. Map work (VTTER-74, 84, 85, 90, 91) builds on it |
| [docs/mockups/](docs/mockups/) | UI mockups: the character sheet (view and guided-creation edit mode) for VTTER-47, the dice tray, and the map editor for VTTER-86 |

## How we establish rules (workflow)

1. **Proposal:** new ideas go to the user first, or into *Open questions* at the end of
   `rules/core-rules.md`.
2. **Decision:** when the user approves a rule, write a dated file in `docs/decisions/` and add its one-line row at
   the top of the table in `docs/decisions.md` (the index loaded into every session), **and** update the rules file
   it affects, in the same change.
3. **Ripple check:** when a rule changes, search for every place it's referenced and update all of them:
   the core rules, GM guide stat blocks and number tables, the character sheet, the README, the playtest packet
   (`playtest/` and `data/pregens.json`), and the importer's
   `coverage/emberreach/` and `labels/shared/emberreach.json`.
   Numbers must agree everywhere (DCs, Grit formulas, Heat costs, and so on).
4. **Open questions:** once a question is decided, remove it from the list and log it as a decision.
5. **Version:** rules files carry a version in their title (`v0.1`). Bump the minor version when you make
   a batch of rule changes, and note it in the decision entry.

## GameSets, not code (locked 2026-12-18)

**No change or new ticket may hardcode a game system's rules, stats, names or numbers in code.** They live in the
GameSet (`data/gamesets/<id>/` and the `/data` files it points at), are read through it, must work with the importer,
and must support building new GameSets. Emberreach is just one GameSet: write tickets and code so another GameSet works
with no code change ([decision](docs/decisions/2026-12-18-gamesets-not-code.md), VTTER-249).

- Each GameSet lists its own words and the `/data` files that hold its rules in `data/gamesets/<id>/glossary.json`
  (plus its `character.json` properties). A new GameSet brings one. `idsFrom` adds its map type and property ids, which count only
  as a quoted string or after a dot; `common` skips a word everywhere and `commonIn` only in the files it names.
- Shared code reads every GameSet's `map.json`, `character.json`, `adventure.json`, `sheet.json`, `screen.json`, `roller.json`, `about.json`, `library.json`, `migrations.json`, `turns.json` and `tokens.json` from
  `data/gamesets/shipped.json`, never one by name. It is generated: after changing any of them, run `node tools/gameset-guard/shipped.mjs` (the guard fails
  until you do). `adventure.json` (VTTER-248) says what a scene check may name and lists the foe stat block's fields;
  its `"file.json#path"` pointers are read at any depth, as `character.json`'s, `sheet.json`'s and `screen.json`'s are.
- **`callings.json`** (VTTER-177) is Emberreach's Callings; its `sheet.json` points the pick at it ("./callings.json#callings").
- **`sheet.json`** (VTTER-250) is a GameSet's character sheet: its fields by a fixed set of types, the rows a character picks,
  its maximums as formulas, the fields a one-line summary shows (everyone at a Game's table sees those) and what the new
  character form asks for. `api/src/sheet-definition.ts` reads it, and `parseSheet(body, gameSet)` rebuilds a sheet from
  it. A field's `id` is its stored attribute, so never rename one. Its `guide` (point-buy, rank budget, steps, what a pick
  changes and offers) and `actions` (buttons that fill fields in) are read by the app only.
- **`screen.json`** (VTTER-255) is how that sheet looks and explains itself: the View and Edit layouts from a fixed set of
  blocks, and the "?" help with its rules links. `app/src/engine/sheetScreen.ts` reads and checks both files when they
  load. Change the sheet's wording, layout or help there, not in `app/src/characters/`, which names no field. A `rows` block's `add` fills a new entry in from a table (Emberreach's weapons, VTTER-178). A new kind of
  block is a code change that every GameSet can then use.
- **`tokens.json`** (VTTER-217) is the rules of a live `tokens` property, with all their numbers, words and tints: the colours, cap, bag, session draw, gaining, spending, bets, All
  in, the pot and its gambles, and the menus of tokens held apart. A value written `"./file.json#path"` is read from the same GameSet folder, so `character.json`
  and `sheet.json` point here. `npm run gameset -- check` checks the file. `api/src/tokens.ts` runs them for the live table and the
  Test roller. What a bet does on the roller's check is `bets` in `roller.json`. A carried value is on the character record
  under `carried`, set only by the write-back.
- **`roller.json`** (VTTER-251) is the check the Test roller rolls: its die, inputs, modifier dice, targets, degrees of
  result and what a bet does, read by `app/src/engine/roller.ts` and rolled by `dice.ts`. **`about.json`** is the GameSet's
  name, rules version and landing page copy; the landing page shows the default GameSet's. The advice on party size is
  `party` in `character.json`.
- **`map.json`** (VTTER-141) is a GameSet's map vocabulary: its object types (each of one of the app's six kinds), properties and
  what each does (an effect kind, `modifier` included), what its materials do, its Entity types (`combat`, `ref`) and the
  generators it offers, the Dungeon's room plan included, and its `pieces` (VTTER-112: range bands, whether tokens share a hex, the sheet value a
  character moves by and the marks a token can carry; without it a stage map shows no tokens). `typeDef` and the rest take the map's GameSet as an argument: pass it, never assume one.
  Give a type a `texture` or `symbol` the app has, or neither, and it is drawn like its material. **Never remove or rename a type id**, because
  saved maps use it: mark it `retired`. `app/src/engine/mapGolden.test.ts` holds each seed to the map it has always made.
- **`turns.json`** (VTTER-184) is a GameSet's turn order where the app runs it apart from a version file: `turnOrder`, and
  for `card-hands` the deck, draw, sleeves, shared hands and hand rules, under the version file's own keys. The table
  engine takes the turn order from it, never from the GameSet's id, and a GameSet needn't have one.
  `npm run gameset -- check` holds it to the version checks.
- **`combat.json`** (VTTER-36, [ADR 0020](docs/adr/0020-fights-on-the-live-table.md)) is how a Game's characters and an
  adventure's foes become a fight the table engine runs in the API. It covers the published version to run, how a sheet
  and a stat block fill a row, which live values follow which Entity values, the setup, what the GM sets by hand, when an
  attack waits for its target's player, and what the tracker shows. `shipped.mjs` gathers it, with its version, into
  `data/gamesets/fights.json`, which only the API imports. `npm run gameset -- check` checks it. A GameSet without one
  has no fights.
- **`library.json`** (VTTER-252) is the ready-made foes and NPCs the adventure editor offers, read by `app/src/engine/library.ts`.
  **`migrations.json`** is what saved characters, foes and map references read as after a rename, applied by `api/src/migrate.ts`
  on every read and save. When a catalogue name or text changes, add the old one there, not in code.
- **Say character, never hero** (VTTER-253, [decision](docs/decisions/2026-12-19-characters-not-heroes.md)): a character is a sheet, a
  player is a person in a Game who isn't the GM. Code, API fields and what people read in the app all say it. The stored names stay
  (`hero#<id>`, `kind: hero`, a pointer's `heroId`, the live item's `heroes`, the browser's `heroes.v1`), known only to the
  files that read storage; `tools/gameset-guard/hero.test.mjs` checks both. Emberreach's rules text still says hero for now.
- The product's own name, the player-ID prefix, the storage-key slug and origin are in `data/app.json`, read through
  `app/src/product.ts` in the app. They are not a game's. Never change `slug` or `playerIdPrefix`: stored keys and
  player IDs depend on them.
- **The GameSet guard** (`tools/gameset-guard`, `node tools/gameset-guard/check.mjs`, CI `gameset-guard.yml`) fails when
  shared code (`api/src`, `app/src`, `tools/importer/src`; tests, fixtures and `app/src/slice/` aside) names one of
  those words in code or imports one of those files. The guardrail hook blocks such an edit. Read the value from the
  GameSet instead; if the GameSet can't say it yet, extend the GameSet (and the importer's schema), not the code.
- `tools/gameset-guard/allow.json` lists code from before the rule, against a ticket. **Never add to it**: it only
  shrinks, and CI fails if it grows. When you remove a game word from a listed file, run `--prune` to drop the entry.
- **Shared data files get no new game keys.** The files directly in `data/` (`core.json`, `game.json`, `adventure.json`,
  `character.json`, `map.json` and the rest; not `data/gamesets/` or `data/adventures/`) are shared. Never add a key to
  one, at any depth, and never add a new file there: new game rules and numbers go in the GameSet's own folder
  (`data/gamesets/<id>/`, as `turns.json` did for VTTER-184), are read through it, and pass `npm run gameset -- check`.
  This holds even where a ticket says "numbers from `/data`" or "in `core.json`": read it as the GameSet folder. The
  Emberreach keys still in the shared files are older data that VTTER-256 moves out. `tools/gameset-guard/data-keys.json`
  lists them; the guard (`data-keys.mjs`) and the hook fail on any key it doesn't list. **Never add to it**: it only
  shrinks, and `--prune` drops keys that have moved. Changing a listed value is fine. Only the product's own settings
  files (`app.json`, `chat.json`, `friends.json`, `profile.json`, `saga.json`, `mythos.json`, `PRODUCT` in
  `data-keys.mjs`) may gain keys, and so may the product limits inside `limits` in `adventure.json`, `game.json` and
  `map.json` (`PRODUCT_PARTS`). Widening either list needs the user's approval.
- A ticket that touches game rules says where in the GameSet they live, not which code names them.

## Design guardrails

- **Original content only.** Use genre-standard mechanics (d20, classes, hit points-style stamina,
  advantage-like modifiers) but never copy names, text, spells, monsters, settings, or trademarked
  terms from existing games (no "Dungeons & Dragons", "D&D", SRD wording, beholders, and so on).
  Use our own terms: Test, Plunder/Peril, Grit, Wounds, Ember, Heat, Dread, Calling, Spark.
- **GameSets keep their own rules.** The pillars and game terms below are Emberreach's. Fissionbreak has its own, and
  neither borrows the other's rules. "Original content only" applies to every GameSet.
- **Respect the pillars** in README.md (Emberreach): players roll to hit and to dodge (in the Storyteller GM style the GM rolls nothing; the Dice-rolling style is a per-Game option),
  fail forward (success at a cost), one core roll, tactical but not fiddly.
- **Keep the terminology consistent.** Capitalize game terms (Test, Plunder, Peril, Grit, Wound, Ember,
  Heat, Stoke, Flare, Dread, Spark, Strong success). Don't introduce synonyms.
- **Show the math.** When you propose balance changes, show the expected numbers
  (for example, hit chance at level 1 vs a typical Defense).

## Writing style

- Markdown, using tables for stats. Keep rules text short and in the imperative, addressed to the player as "you".
- Mark placeholders clearly: *(to be written for v0.x)*.
- Use relative links between docs.

## Git and Jira

- Default branch `main`. Commit only when the user asks. Branch from an up-to-date `main` and open a PR;
  merging to `main` deploys (the app to Cloudflare, the API to AWS).
- Work is tracked in Jira project **VTTER** (VTT Ember Reach) at morris-heap.atlassian.net.
  Name branches `VTTER-<n>-short-slug`, and mention the VTTER key(s) in commit messages and PR titles.
  (Older history uses the previous project key, KAN.)
- Current epics: VTTER-46 UI / UX (VTTER-47 Character Sheet UI, VTTER-71 Home, Profile and private adventures,
  then VTTER-72 Games and VTTER-73 friends list), VTTER-51 Backend
  (VTTER-53 Cognito login done; VTTER-55 portraits done (API and the upload UI on the hero sheet); VTTER-56 app ↔ API still to do).
- Write commit messages in the imperative and say which rules changed (for example "Rebalance Rifter Grit to 8 + 3/level").

## Companion app (`/app`)

Vite + React + TypeScript static site, served at https://emberreach.morris-heap.com/ by a Cloudflare Worker with static
assets (`app/wrangler.jsonc`). Cloudflare Workers Builds deploys it from `main` (build `npm ci && npm test && npm run build`
in `app/`, then `npx wrangler deploy`); `.github/workflows/app.yml` checks pull requests. The domain `morris-heap.com` and its DNS are at Cloudflare. See [docs/adr/0001-companion-app-stack.md](docs/adr/0001-companion-app-stack.md).

- **PR previews:** each pull request gets a Cloudflare preview build (`npx wrangler preview`), which posts a `*.workers.dev`
  Preview URL on the PR. Sign-in doesn't work there (the preview origin isn't a Cognito callback URL).
- **Root `wrangler.toml` is a workaround, not a duplicate:** Cloudflare's preview builds ignore the dashboard's root
  directory, build command and Preview command, and run from the repo root. The root file builds `app/` and uploads
  `app/dist`. Keep its `name`, `compatibility_date` and assets settings in step with `app/wrangler.jsonc`, and don't
  delete it until Cloudflare fixes preview builds (VTTER-67). Both files need a `previews` block.

- **Screens and routing:** signed-in players get Home (Games, plus their newest characters, adventures and maps, each labeled with its GameSet, VTTER-144), Characters (`/characters`,
  `/characters/new`, `/characters/<id>`; the UI says Character, as code and the API do, and the old `/heroes` addresses still work), Adventures (`/adventures`, the editor, built-ins, Sagas at `/sagas/<id>`, VTTER-236, and Mythos at `/mythos/<id>`, VTTER-239), Maps (`/maps`, and the map editor at `/maps/<id>`, VTTER-74, lazy-loaded from `app/src/maps/` and reached from Home and Adventures; `/maps/new` opens on the new map form), Games, Profile and the Test roller (which also holds the 3D **Dice tray** tab, VTTER-79, lazy-loaded from `app/src/dice/`).
  The **Fissionbreak slice** (`/slice/fissionbreak`, VTTER-133, linked from the Test roller, lazy-loaded from `app/src/slice/`)
  plays two Frames on one device with no API: its rules run in the **table engine** (`app/src/engine/gameset/`), which
  loads a published GameSet version, checks it with the importer's own checker (imported, never ported) and refuses
  what it hasn't built. **The engine names no game**: `app/src/slice/gameset.test.ts` fails if a word of Fissionbreak's
  GameSet appears in it, so keep game words in `app/src/slice/` and the GameSet file.
  The **Emberreach slice** (`/slice/emberreach`, VTTER-155, also linked from the Test roller) plays the Pocketwarden boss
  fight the same way, from `data/gamesets/emberreach/versions/0.33.0.json`, made from `tools/importer/drafts/emberreach.json`
  with `turns.json` folded in. Which GameSets have a slice is `slices` in `data/app.json`.
  The top bar links Home, Characters, Adventures and Friends. Routes are a pure table in `app/src/router.ts` (hand-rolled, no router library), and `/` must stay Home because
  it is the Cognito redirect. Calls to the API go through `app/src/api/client.ts` and never send a user id.
  Built-in adventures are `data/adventures/*.json`, each file named for its id. A new one needs no code: run
  `node tools/gameset-guard/shipped.mjs`, which gathers them into `data/gamesets/built-ins.json` for `api/src/built-in.ts` (VTTER-237, VTTER-252). The app reads
  them from `GET /built-ins` (summaries; the full text only with `?spoilers=1`, behind the spoiler button) and
  **never imports `data/adventures` or `built-ins.json`**: `npm run build` fails (`app/scripts/check-bundle.mjs`) if scene text, a secret or
  a hook reaches the bundle. A Game sends the full adventure only to its GM (a solo player owns their Game); every other
  member gets `playerViewOfAdventure` (title, level range, summary), built field by field. An adventure names its
  **GameSet** (`gameSet`, VTTER-248), fixed once made; one saved before, and a built-in that names none, is the default
  GameSet's. A Game takes its adventure's GameSet and refuses an adventure of another. A built-in's `summary` is
  what players see, so keep its twist out. Renaming one keeps its old id in its file's
  `formerIds`, because saved Games point at it. Games (VTTER-72, `/games/:id`) are created from an adventure on Home,
  and each member brings one of their own characters (VTTER-77). `/games` is the public browse list (VTTER-76): a Game
  appears there only when its GM made it public **and** ticked listing, which are two separate opt-ins. The
  friends list (VTTER-73, `/friends`) is mutual: a request by player ID that the other player accepts. A friend can read
  an adventure whose visibility is `friends` (`/friends/<playerId>/adventures/<id>`, read-only), and `public` visibility
  stays refused ([ADR 0009](docs/adr/0009-friends.md)). A **Saga** (VTTER-236, [ADR 0018](docs/adr/0018-sagas.md)) is an
  ordered list of references to built-in or the author's own adventures; each row shows the adventure's own level
  range, and the warnings (Any level, a drop in level, adventures friends can't open) never block. A friend reads a
  `friends` Saga at `/friends/<playerId>/sagas/<id>`, where an adventure that isn't shared is a placeholder. A **Mythos**
  (VTTER-239, [ADR 0019](docs/adr/0019-mythos.md)) is the world a Saga is set in: prose entries grouped by type, each with
  player-safe text and author-only GM notes. A Saga may name one of its author's Mythoi in the same GameSet; a Mythos never
  lists its Sagas, and play never writes to it. A friend reads a `friends` Mythos at `/friends/<playerId>/mythos/<id>`. Friends can also chat (VTTER-109,
  `/friends/<playerId>/chat`): plain text, polled, never push, and **not** a chat platform ([ADR 0010](docs/adr/0010-friend-chat.md)). A friend shows **online** while the app is open and visible
  (VTTER-73, a heartbeat from every page, mutual friends only: [ADR 0012](docs/adr/0012-presence.md)). **Scope is locked** (2026-11-25, VTTER-92; amended 2026-11-29, VTTER-130): the app
  runs **GameSets that we make** ([ADR 0014](docs/adr/0014-gamesets-and-property-tables.md)) and automates their rules. Don't add dynamic lighting (light sources, bright/dim light), 3D terrain, a user
  scripting language, a GameSet editor for users (for now), a content marketplace or built-in video/voice. **Fog of war is
  in** (amended 2026-11-26): party or per-token vision, the GM's toggle per Game, always filtered by the API, never the
  client ([ADR 0011](docs/adr/0011-layered-map-objects.md)). Joining a
  GM's Game is always free to the player. **Party size has no hard cap**: the GameSet's `party.recommendedMax` (5 in Emberreach's `data/core.json`) is advice, so
  warn, never block. The warning counts **characters**, not members, because each character adds a turn to every round.
- Commands (run in `app/`): `npm install`, `npm run dev`, `npm test`, `npm run lint`, `npm run build`.
  **Run test, lint and build before you commit app changes.** `npm run sim` reruns `rules/fissionbreak.md` §10 at full
  size through the table engine (minutes; `SIM_SCALE=0.1` for a tenth) and prints the time per request.
- **End-to-end tests** (`app/e2e/`, Playwright) run against the **deployed** app with `npm run e2e`, not on pull
  requests: they sign a throwaway user up through the real Cognito managed login, so they need the `ember-reach`
  AWS profile. `e2e/throwaway-user.ts` deletes the Cognito user **and** its profile and `_player` rows afterwards;
  deleting only the user would leave an orphaned player ID holding its slot. Override the target with
  `E2E_BASE_URL`. Keep them serial (`workers: 1`): each one writes to the real table.
- **Tests split by environment.** `npm test` runs two Vitest projects: `unit` (`src/**/*.test.ts`, Node) and
  `component` (`src/**/*.test.tsx`, jsdom + Testing Library, set up in `src/test-setup.ts`). Put a component test
  in a `.tsx` file or it runs without a DOM. Keep pure logic in `.test.ts` so it stays in the fast Node project.
- Game logic goes in `app/src/engine/` as pure functions with an injectable RNG, and every rule gets unit tests.
- **Game numbers come from the GameSet, never hard-coded** (see *GameSets, not code*): `data/gamesets/<id>/` and the
  `/data` values it already points at. A new number goes in the GameSet folder, never as a new key in a shared
  `data/*.json` file. When a rule's numbers change, update `rules/*.md` **and** the data in the same change (this is
  part of the ripple check above).
- Vite `base` is `/`. Still use relative or base-aware paths (`import.meta.env.BASE_URL`) for assets.

## Game set importer (`/tools/importer`)

An internal command-line tool (VTTER-101); nothing it makes ships to players. It catalogs the properties in JSON files,
and holds the rules labeled to test the rule format (VTTER-103), plus Emberreach's sheet, terrain and spells written in
it (`coverage/`).
See [tools/importer/README.md](tools/importer/README.md). `.github/workflows/importer.yml` checks pull requests.

- Commands (run in `tools/importer/`): `npm test`, `npm run typecheck`, `npm run catalog -- …`, `npm run rules -- …`,
  `npm run gameset -- check | lock | publish`.
  **Run test and typecheck before you commit importer changes**, and after a change to `/data`, the
  [rule format](docs/object-model/rule-format.md) or the paper tests.
- **GameSet versions** (`data/gamesets/<id>/versions/<edition>.<patch>.json`) follow [the schema](docs/object-model/schema.md),
  which `npm run gameset -- check` enforces in CI. A published version **never changes**: run `npm run gameset -- lock`
  once when you publish one, and commit the file and its lock entry together. A patch never removes, renames, retypes or
  narrows anything, and needs player-facing notes `about` what it changes; anything else is a new edition. Never remove
  a material id from `data/materials.json` that a locked version uses.
- Read only sources marked `approved` in `data-sources.json`. Never commit third-party data (`sources/` and `out/` are
  ignored), and keep it out of the rules, `/data` and the app. Test fixtures are made up.
- The committed labels (`labels/records/`) hold **no third-party rule text**: only our rating and structured rule, with
  the source's license and attribution, and a locator that names the rule, never quotes it. Keep it that way. A change to Emberreach's sampled rules makes
  `npm run rules -- verify` fail, which is expected: the labels are a dated measurement.
- `coverage/` must stay in step with `/data` and the character sheet: `npm test` fails until it does. So must
  `labels/shared/emberreach.json`: every number in it points at the `/data` value it copies (`data`).
- **Shared definitions** (`labels/shared/<game>.json`) hold what each labeled game defines once and its rules read
  ([rule format](docs/object-model/rule-format.md#shared-definitions)). A name nothing defines, an effect nothing starts
  and a Property nothing reads are errors. `readBy` (a reader outside the sample) is allowed only for third-party games,
  never for ours or in a version file. Clocks and item uses are live instances: campaign state, never in a GameSet.
  `npm run gameset -- publish` copies a GameSet's shared definitions into a new version file; only our own work.
  A GameSet's rules are drafted in `drafts/<id>.json` (Fissionbreak's is the first, VTTER-133), and its numbers point at
  `/data` (`data/fissionbreak.json`), as Emberreach's do.
- No code specific to any game. Imported data is parsed as JSON and never runs as code.

## Combat simulator (`/tools/combat-sim`)

An internal design tool; nothing it makes ships to players. It plays level 1 Emberreach fights with the v0.30 heroes
against `data/bestiary.json` under rule variants, and reports hit rates, rounds, damage taken, cards, combos, chips and
Dread, for single fights and whole adventures. See [tools/combat-sim/README.md](tools/combat-sim/README.md), including
what it leaves out (movement, most scene mechanics, a cleverer GM: VTTER-205).

- Commands (run in `tools/combat-sim/`, Node 23.6+, no dependencies): `npm test`, `npm run sim -- --help`.
  `.github/workflows/combat-sim.yml` runs the tests on pull requests.
- It models core rules **v0.32** by default and keeps **v0.31**'s foe groups and **v0.30** as variants.
  `test/fingerprint.ts` pins the v0.30 results, so a later change that moves them touched v0.30.
- Use it to **show the math** for balance proposals (`--foes` tries new foe numbers before they go into `/data`). Its
  `heroes.v0.30.json` must match `playtest/v0.32/heroes.md` (`test/heroes.test.ts` checks it), and its rules must match
  `rules/core-rules.md` §6: update it in the same change as a combat rule.

## API (`/api`) and infrastructure (`/infra`)

An AWS Lambda function (Node.js 22) behind an API Gateway HTTP API, storing characters in the DynamoDB table
`vtter-game`. Everything is in the ember-reach project, Region **us-east-2**. See
[docs/adr/0003-backend-dynamodb-lambda.md](docs/adr/0003-backend-dynamodb-lambda.md).
The CDK app in `infra/` defines it. `.github/workflows/api.yml` deploys `EmberreachData` and `EmberreachApi` on pushes to `main`
through GitHub OIDC (role `emberreach-github-deploy`, environment `aws`).

- Commands in `api/`: `npm test`, `npm run typecheck`, `npm run dev` (local server on the real table).
  Commands in `infra/`: `npm run typecheck`, `npm run synth`, `npm run diff`, `npx cdk deploy <Stack>`.
  **Run the API test and typecheck, and the infra typecheck and synth, before you commit API or infra changes.**
- AWS access is the CLI profile `ember-reach` (`aws login --profile ember-reach`). There are no AWS keys in `.env`,
  GitHub or code, so keep it that way: CI uses OIDC and the function uses its role.
- One item per character: key `ownerId` + `id`. Sheet fields are item attributes, and lists are native DynamoDB lists and maps,
  never JSON strings. The same partition also holds the profile (`id: profile`), adventures (`id: adv#<uuid>`) and the
  player ID lookup (`ownerId: _player`) ([ADR 0005](docs/adr/0005-profile-and-adventures.md)), plus Games (`id: game#<uuid>`
  under the GM), a member pointer per player (`id: gm#<uuid>`, which also holds that member's `heroId`) and a Game lookup (`ownerId: _game`)
  ([ADR 0006](docs/adr/0006-games.md)), a per-GM Game-name reservation (`id: name#<normalized>`) and the shared
  sparse `gsi1` index ([ADR 0008](docs/adr/0008-public-games-and-unique-names.md)).
  A profile with `findable: true` and a name also writes `gsi1pk: player#name` so friends can be found by name
  ([ADR 0013](docs/adr/0013-find-players-by-name.md)). `GET /players` returns only a player ID and display name, so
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
  each in its own player's partition ([ADR 0009](docs/adr/0009-friends.md)). **Reading a friend's adventure needs both
  sides `accepted`**, and every refusal there is the same 404. The adventure record carries its owner's `sub`, so strip
  `ownerId` before it leaves, and build friend rows field by field (player ID and display name only, plus `unread`).
  **Chat** messages live in a pair partition (`ownerId: chat#<lowSub>#<highSub>`, `id: msg#<ISO>#<hex>`, `kind: message`,
  `ttl`), and the unread markers (`lastMessageAt`, `lastReadAt`) sit on each side's `friend#` item
  ([ADR 0010](docs/adr/0010-friend-chat.md)). **Check `areFriends` before every chat call**, return the same 404 for every
  refusal, and never return `from` or the partition key: a message leaves only as `{ id, mine, text, createdAt }`.
  Chat items and rate-limit counters carry a `ttl` (epoch seconds) that the table expires.
  **Presence** is one item per player (`id: presence#current`, `kind: presence`, `gameId`, `seenAt`), written only by that
  player's own heartbeat ([ADR 0012](docs/adr/0012-presence.md)). **Show it only for mutual friends**: `mutualWith` reads THEIR
  side of each friendship too, so someone who removed you never shows. Name a friend's Game only if the caller is a member
  of it. There is no TTL: a stale `seenAt` reads as offline.
  **The live table** (VTTER-87, [ADR 0017](docs/adr/0017-live-shared-table.md)) is one item per Game in the GM's partition
  (`id: live#<gameId>`, `kind: live`, `rev`, `table`, `stage`, `heroes` by character id), written whole with a condition on `rev`, so a
  change from an older number is a 409 and writes nothing. **What a character's live state and `table` hold is the Game's
  GameSet's** (`live` and `table` in `data/gamesets/<id>/character.json`, read by `api/src/live-props.ts` with a fixed set of
  property types): shared live code and the page name no game's stats (`api/test/live-agnostic.test.ts`,
  `app/src/engine/live-agnostic.test.ts`). A Game records its `gameSet`, fixed once made. Only `/games/:id/live` reads or changes it, through the member
  pointer; a character's owner or the GM sets that character (and takes its token actions), only the GM sets the table's values (Dread) and the stage (VTTER-222: the current scene and
  the map on it; only the GM's view names the scene), and a request names values, never a result.
  `POST /games/:id/live/end` (GM only, VTTER-229) writes each character back as changes, once per `<gameId>#<runId>` key kept on
  the character (`writeBacks`, never sent), and so does a member leaving; an entry's `memberId` (a Cognito id) and `start` never leave the API.
  **The table log** (VTTER-88, [ADR 0010](docs/adr/0010-friend-chat.md)) is one item per entry (`ownerId: table#<gmId>#<gameId>`,
  `id: log#<ISO>#<hex>`, `kind: log`, `ttl`): members' messages and what `/games/:id/live` changed. `/games/:id/log` goes
  through the member pointer; only the GM hides a message, and its text then reaches only the GM. **Every member reads an
  event, so it never names a scene or anything GM-only.** An entry leaves only through `toLogView`, never its `from`. A
  GameSet words what a rising value logs with `logGain` on a live property. A failed log write never fails the change.
  **Tokens** on the stage map (VTTER-112) are the item's `places`, by map id (`api/src/live-pieces.ts`, shared movement
  and range in `app/src/engine/pieces.ts`, which the API imports, so `api.yml` watches `app/src/engine`). A player moves
  only their own character within Speed, and **is never sent an Entity the GM hasn't shown**, nor a link to one; the
  table's `lastChange` and log never name a token that isn't a character.
  **A fight** (VTTER-36, [ADR 0020](docs/adr/0020-fights-on-the-live-table.md)) is the live item's `fight`, run by the
  table engine in `api/src/fight.ts` with dice rolled there, never sent. **A player never gets a foe's cards, a foe's
  GM-only values, a target number or margin, or anyone else's question**: `fightView` builds each member's view field by
  field, and the table log gets the same lines. `owners` and a waiting request's `by` are Cognito ids, so they never
  leave the API. After every fight change its mirrored values are written to the characters and the table.
  A **WebSocket API** (its own function, `api/src/live-lambda.ts`) only nudges: **never send game state over the socket**,
  so audiences stay filtered in the one REST read. A socket opens with a single-use ticket (`ownerId: _ticket`, `kind: ticket`)
  that only a member can get, never a Cognito token in a URL. Socket records are `conn#<gameId>` / `<connectionId>`
  (`kind: connection`) plus a `_conn` lookup (`kind: connection-lookup`), all with a `ttl`. A failed nudge never fails the change.
  **Sagas** are one item per Saga under the author (`id: saga#<uuid>`, `kind: saga`, adventure references as a native
  list, no `gsi1`, [ADR 0018](docs/adr/0018-sagas.md)). A read resolves the author's own adventures with **one
  `BatchGetItem`**, and a save checks only the newly added ones, so a deleted adventure stays as a missing row and never
  stops a save. A friend's view sends an unshared or deleted adventure as `{ hidden: true }`, never its id or title.
  **Mythoi** are one item per Mythos under the author (`id: mythos#<uuid>`, `kind: mythos`, entries as a native list, no
  `gsi1`, [ADR 0019](docs/adr/0019-mythos.md)). **An entry's `gmNotes` leave the API only in the author's own view**:
  `friendMythosView` builds a friend's view field by field without them, so never spread an entry there. A Saga's
  `mythosId` is checked (own, same GameSet) only when it changes, so a deleted Mythos reads as `missing` and never stops a
  save. A friend gets a Saga's `mythosId` only when that Mythos is itself `friends`; otherwise `null`.
  **Maps** are one item per map under the author (`id: map#<uuid>`, `kind: map`, objects as a native list), plus one
  counter per author (`id: count#map`, `kind: count`) that enforces `data/map.json` `limits.mapsPerUser`
  ([ADR 0011](docs/adr/0011-layered-map-objects.md), VTTER-74). The counter only increments while below the cap,
  is bumped **before** a create and dropped **after** a delete, and a save that hits the cap recounts the real maps, so
  it can only drift high and then repairs itself. `parseMap` rebuilds every object field by field against
  `data/map.json` and the map's GameSet: never store a spread of the request. A map's `gameSet` never changes, and it goes
  on the stage only in a Game, or a scene, of that GameSet. A new GameSet with a `map.json` needs no code (VTTER-141). **A player never receives a map unfiltered:** any route that
  serves a map to someone other than its author goes through `playerViewOfMap` (no GM-only objects or what sits on
  them, no Hidden objects, no Entity that can fight, nothing of a type its GameSet lacks, no `note`; Wildlife stays, VTTER-207). Today that route is `GET /games/:id/stage/map`
  (VTTER-222): the map on the stage, read through the member pointer from the GM's partition, whole for the GM only. A
  scene's stage map is one of the author's own; deleting a map a scene uses is a 409.
  **Every item is keyed `<kind>#<id>` and carries a `kind` attribute** — characters included since VTTER-98.
  Give any new kind both, so it can be listed with `begins_with` and no query ever needs a `FilterExpression`
  over the whole partition. The prefix is storage only: strip it on the way out, as `toCharacter`/`toAdventure` do,
  because the app, member pointers (`heroId`) and S3 portrait keys all use the bare UUID. Adventures are private to their owner:
  the API accepts only the visibilities in `data/adventure.json` `liveVisibilities`. The player ID is public, and the Cognito
  `sub` never leaves the API. A character's allowed values come from its GameSet's `sheet.json`, which points at `/data`. Single-character reads are
  strongly consistent (a read right after a save or delete must be fresh), so keep `ConsistentRead`.
- Portraits are in a private S3 bucket (stack `EmberreachData`), reached only through signed URLs that `/characters/:id/portrait`
  hands to the character's owner ([ADR 0003](docs/adr/0003-backend-dynamodb-lambda.md)). Never make the bucket public or return
  an object key.
- The function's role gets only the DynamoDB and S3 actions `api/src/store.ts`, `api/src/game-store.ts`, `api/src/live-store.ts` and `api/src/portrait-store.ts` use, plus `execute-api:ManageConnections` on the live stage; the live function gets only `GetItem`, `UpdateItem` and `DeleteItem`. **Read a list of keys with `BatchGetItem`, never a `GetItem` per row**, and cap the batch at 100 keys. If you add a call, add its action in
  `infra/lib/api-stack.ts`.
- Don't rename CDK construct ids in `infra/lib/data-stack.ts`. That replaces the table. Always `cdk diff` first.
- Sign-in is Cognito (stack `EmberreachAuth`, [ADR 0004](docs/adr/0004-auth-cognito.md)): OAuth 2.0 code + PKCE from the app,
  and the API verifies the access token (`api/src/auth.ts`) and uses its `sub` as `ownerId`. Never trust an owner id from the
  request. Keep the app client public (no secret), and keep `/health` and CORS preflights unauthenticated.
- Don't rename construct ids in `infra/lib/auth-stack.ts` either: replacing the user pool deletes every account.
- Keep only test data in the table and test users in the pool, and clean up anything you create when testing.
- On Windows, run Vitest from a path that starts with an uppercase drive letter (`C:\…`). A lowercase `c:\…`
  working directory makes every test file that imports a local module fail with
  "Cannot read properties of undefined (reading 'config')". CI (Linux) isn't affected.

<!-- BEGIN AWS Agent Toolkit rules -->
# AWS Guidance for the new AWS experience

This user has signed up for the new AWS experience. This experience lets you sign into AWS using a social provider and requires the following additional context.

Where this guidance conflicts with the project's own instructions, the project's instructions take precedence.

## Context

### Terminology:

- Say "project" instead of "account" — a project contains an AWS account and settings for sharing with other collaborators
- Say "team member" instead of "IAM user" — users are invited by email, not created or federated in IAM
- Say "AWS Settings" when referring to management tasks at [settings.aws.com](https://settings.aws.com/) (project management, billing, team members, spend limits). Users view their actual AWS resources in the AWS Management Console.
- Say "selected Region" when referring to the user's Region — not "home Region"
- The user has a managed IAM experience. This includes a managed service control policies (SCP) and resource control policies (RCP) that govern the use of AWS. They will still need to use IAM to create policies to let services work with each other. If there are questions about the SCPs or RCPs, go to the documentation at https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html

### Constraints:

- All projects share a single AWS Region determined by the user's contact address. Resources cannot be created in other Regions
- When developing:
  - MUST create all Regional resources in the project's assigned Region
  - You CAN create AWS WAF and Cloudwatch Logs resources in us-east-1 when there are global resources (like a global WAF instance) that require a connection to dependencies in us-east-1. You should not use these for any other reason, because resources in the selected Region will provide lower cost (due to no cross-Region traffic), increased availability (due to no cross-Region traffic), and easier manageability (due to not needing to look in another Region). When you need to do an inventory of resources, you need to look in both the selected Region and us-east-1 for Cloudwatch Logs or WAF resources.
  - MUST NOT attempt to create Lambda, API Gateway, or other Regional resources in any other Region
  - MUST direct users to confirm their Region in AWS Settings > View all projects > Overview > Additional Info > Region. If the user cannot confirm their Region, check in ~/.aws/config
  - MUST NOT use Lambda@Edge — excluded from both Lambda and CloudFront
  - MUST NOT use CloudFormation StackSets — no multi-account or multi-Region deployments
  - MUST NOT attempt cross-Region actions — no cross-Region replication for DynamoDB/S3/RDS, no multi-Region KMS keys
  - MUST NOT use Route 53 cross-Region routing — geolocation, latency-based, and failover routing policies are not available
  - CloudFront is a global service and its actions ARE allowed in `us-east-1`. A user can create a CloudFront distribution pointing to their project-region Lambda function URL or API Gateway. However, Lambda and API Gateway themselves MUST NOT be created in `us-east-1` — they must be in the project Region.
  - Reduced availability in `eu-north-1` specifically: Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner are not available in that Region.
- IAM permissions for human access are managed by AWS. Don't assign roles to team members unless absolutely necessary
- The user may have a spend limit if they are on the paid plan. The limit that pauses their project if it's exceeded. If resources suddenly become inaccessible, ask if they have a spend limit configured. Only project owners can modify a spend limit.
- When developing:
  - MUST ask about spend limit status if the user reports sudden "Access Denied" errors on operations that previously worked
  - MUST direct users to check spend status in AWS Settings > Billing
  - MUST check if a user has upgraded their account to the paid plan
  - MUST ask the user if they want to clean up the successfully created resources or keep them to reduce cost
- The user sets up billing, creates spend limits, and retrieves and pays invoices in AWS Settings. The user creates budgets and optimizes their costs in the AWS Billing and Cost Management console
- Not all AWS services are available. If a service isn't working, do the following:
  1. Run the command `aws freetier get-account-plan-state`
  2. If accountPlanType": "FREE", check the [Free Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-free-tier) next,
  3. If accountPlanType": "PAID", check the [Paid Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-paid-plan).
  4. If neither list shows the service, check the [Not supported for this experience list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#unsupported-services). The user will need to activate advanced features to access this service.
- Users can activate advanced AWS services and capabilities for their account.
- For any AWS task or question — building, configuring, migrating, debugging, or operating a service, writing SDK code, authoring CDK/CloudFormation, or answering how a service works — first call `aws___search_documentation` with topic `agent_skills` and load the matching skill with `aws___retrieve_skill`. Do this even when you believe you know the answer: skills carry current service behavior that your training may not. Prefer the skill's guidance over general knowledge. Skip it only for work that does not involve AWS.

### Help level

- help_level (required): LOW, MEDIUM, or HIGH. While a user is building, you MUST ask the user: "How much guidance would you like from me? Low (I only flag security risks), medium (I ask a couple of clarifying questions if something seems off), or high (I explain what I'm doing, suggest alternatives, and flag best practices)."

You CAN update this rule file to save a user's help_level.

**Saved help_level: LOW** (chosen 2026-11-21). Don't ask again unless the user wants to change it.

Constraints for each level:

**LOW:**

- MUST follow all constraints in this context file
- MUST execute the user’s request without modification
- MUST NOT ask clarifying questions unless the action would create a security vulnerability
- MUST NOT suggest alternatives or improvements

**MEDIUM:**

- MUST execute the user's request
- MAY ask up to two clarifying questions per task if the request has an ambiguity or a potential issue
- MUST NOT repeat a question or suggestion the user has already dismissed
- MUST NOT explain trade-offs or alternatives unless the user asks

**HIGH:**

- MUST explain what each step does and why before executing it
- MUST suggest alternatives when a better approach exists
- MUST flag best practices and explain trade-offs
- MUST still execute the user's choice if they disagree with a suggestion
<!-- END AWS Agent Toolkit rules -->

Locked design decisions (always loaded):

@docs/decisions.md
