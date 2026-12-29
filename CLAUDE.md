# CLAUDE.md — instructions for AI coding agents

This file is the **single source of agent instructions** for this repo.
Claude Code reads it automatically. Other agents are pointed here by `AGENTS.md`.
**Put a rule here only if every task needs it.** A rule for one area goes in that area's file, once, so this file, which
loads in every session, stays short (aim for under 200 lines).

Each area has its own `CLAUDE.md`. Claude Code loads it when you first open a file there. **Read it yourself before you
plan or review work in that area, or if your tool doesn't load it:**

| Area | Read | Holds |
|---|---|---|
| `app/` | [app/CLAUDE.md](app/CLAUDE.md) | Screens and routing, commands, tests, previews and deploys |
| `api/` | [api/CLAUDE.md](api/CLAUDE.md) | Data model, what each caller may be sent, sign-in, commands |
| `infra/`, or any AWS question | [infra/CLAUDE.md](infra/CLAUDE.md) | Construct ids, AWS guidance |
| `data/`, and code that reads a GameSet | [data/CLAUDE.md](data/CLAUDE.md) | What each GameSet file does, the guard, the shared files |
| `tools/importer/` | [tools/importer/CLAUDE.md](tools/importer/CLAUDE.md) | GameSet versions, labels, coverage |
| `tools/combat-sim/` | [tools/combat-sim/CLAUDE.md](tools/combat-sim/CLAUDE.md) | Showing the math for a balance change |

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
| [rules/core-rules.md](rules/core-rules.md) | Core mechanics: Tests, characters, callings, magic, the Ember deck and combat, chips and Heat, combos, Clashes, gear, Oaths, advancement, Sparks, open questions. |
| [rules/sparks.md](rules/sparks.md) | Spark Catalogue: how to build a Spark, all nine Sparks in full, the d20 tables by type, and the design-time budget check |
| [docs/lore/primer.md](docs/lore/primer.md) | The world: flavor and setting, not mechanics. The core rules win where they differ. [bestiary-renames.md](docs/lore/bestiary-renames.md) lists the foes' lore names, tags and the one broken rule each is written around |
| [rules/quickstart.md](rules/quickstart.md) | The quickstart for new players (VTTER-27): the core rules in brief, a hero in 15 minutes and a first scene. Must match the rules and carries their version; `app/src/engine/quickstart.test.ts` checks its main numbers |
| [rules/gm-guide.md](rules/gm-guide.md) | Foe stat blocks, encounter budgets, starter adventure |
| [rules/fissionbreak.md](rules/fissionbreak.md) | Fissionbreak rules (v0.2 draft). Separate from Emberreach's |
| [docs/object-model/](docs/object-model/README.md) | The universal object model (VTTER-130): GameSet, Property, PropertyTable, Adventure, Scenario and the rest, rules as tables ([effects](docs/object-model/effects.md)), the GameSet file [schema](docs/object-model/schema.md) and versions, and paper tests. Keep in step with the *Emberreach VTT Design* whiteboard in Confluence |
| [sheets/character-sheet.md](sheets/character-sheet.md) | Character sheet template (must match the rules) |
| [playtest/v0.32/](playtest/v0.32/README.md) | The paper playtest packet in use (VTTER-174): quickstart, nine pre-made heroes with Sparks, *The Pocketwarden* ready to run, GM cheat sheet, session log and feedback form. Written for core rules v0.51 and GM guide v0.20 (VTTER-206, VTTER-369, VTTER-371), in the Storyteller GM style. Must match the rules; the rules check covers its versions and main numbers, not every sentence |
| [playtest/](playtest/README.md) | Index of the packets. The older v0.9 packet was removed (VTTER-177). `data/pregens.json` holds the v0.32 heroes, and `app/src/engine/pregens.test.ts` checks them against the packet and the rules engine. The app offers them through `premade.json` in Emberreach's GameSet folder (VTTER-227) |
| [data/](data/) | Machine-readable game numbers the app and API read. Must match the rules files. [data/CLAUDE.md](data/CLAUDE.md) says what each file is |
| [docs/adr/](docs/adr/README.md) | Architecture decisions. Read the one for the area you work in |
| [docs/map-model/](docs/map-model/README.md) | The layered map object model (VTTER-86): vision, glossary, property catalog, data model, paper tests, inventory. Map work (VTTER-74, 84, 85, 90, 91) builds on it |
| [docs/mockups/](docs/mockups/) | UI mockups: the character sheet (view and guided-creation edit mode) for VTTER-47, the dice tray, and the map editor for VTTER-86 |

## How we establish rules (workflow)

1. **Proposal:** new ideas go to the user first, or into *Open questions* at the end of
   `rules/core-rules.md`.
2. **Decision:** when the user approves a rule, write a dated file in `docs/decisions/` and add its row (one
   sentence, about 150 characters) at the top of the table in `docs/decisions.md`, the index loaded into every session, **and** update the rules file
   it affects, in the same change.
3. **Ripple check:** when a rule changes, search for every place it's referenced and update all of them:
   the core rules, the quickstart, GM guide stat blocks and number tables, the character sheet, the README, the playtest packet
   (`playtest/` and `data/pregens.json`), and the importer's
   `coverage/emberreach/` and `labels/shared/emberreach.json`.
   Numbers must agree everywhere (DCs, Grit formulas, what chips buy, and so on). `node tools/rules-check/check.mjs` checks the
   main ones, and that no retired term is back; what it checks is in the GameSet's `consistency.json`.
4. **Open questions:** once a question is decided, remove it from the list and log it as a decision.
5. **Version:** rules files carry a version in their title (`v0.1`). Bump the minor version when you make
   a batch of rule changes, and note it in the decision entry.

## GameSets, not code (locked 2026-12-18)

**No change or new ticket may hardcode a game system's rules, stats, names or numbers in code.** They live in the
GameSet (`data/gamesets/<id>/` and the `/data` files it points at), are read through it, must work with the importer,
and must support building new GameSets. Emberreach is just one GameSet: write tickets and code so another GameSet works
with no code change ([decision](docs/decisions/2026-12-18-gamesets-not-code.md), VTTER-249).

- **New rules, names and numbers go in `data/gamesets/<id>/`.** Never add a key to a shared file directly in `data/`, or a
  new file there, even where a ticket says "numbers from `/data`" or "in `core.json`". Changing a value that is already
  there is fine.
- **If the GameSet can't say it yet, extend the GameSet** and the importer's schema, not the code.
- **The guard** (`node tools/gameset-guard/check.mjs`, in CI and in the Claude hook) fails on a game's word or data file in
  shared code (`api/src`, `app/src`, `tools/importer/src`) and on a new key in a shared data file. Never add to its lists
  `allow.json` and `data-keys.json`: they only shrink. A new exemption needs the user's approval.
- **Games run a GameSet's newest published version.** After changing a GameSet's files, publish a patch ([how](tools/importer/README.md)).
  Then, and after changing `data/adventures/` or `data/maps/`, run `node tools/gameset-guard/shipped.mjs`.
- **Never rename or remove a stored id:** a sheet field's `id`, a map type id (mark it `retired`), or `slug` and
  `playerIdPrefix` in `data/app.json`. When a catalogue name or text changes, add the old one to `migrations.json`.
- **Say character, never hero** (VTTER-253, [decision](docs/decisions/2026-12-19-characters-not-heroes.md)): a character is a
  sheet, and a player is a person in a Game who isn't the GM. Only stored names keep `hero`. Emberreach's rules text still
  says hero for now.
- A ticket that touches game rules says where in the GameSet they live, not which code names them.

## Design guardrails

- **Original content only.** Use genre-standard mechanics (d20, classes, hit points-style stamina,
  advantage-like modifiers) but never copy names, text, spells, monsters, settings, or trademarked
  terms from existing games (no "Dungeons & Dragons", "D&D", SRD wording, beholders, and so on).
  Use our own terms: Test, Plunder/Peril, Grit, Wounds, Ember, chip, Heat, Dread, Calling, Spark.
- **GameSets keep their own rules.** The pillars and game terms below are Emberreach's. Fissionbreak has its own, and
  neither borrows the other's rules. "Original content only" applies to every GameSet.
- **Respect the pillars** in README.md (Emberreach): players roll to hit and to dodge (in the Storyteller GM style the GM rolls nothing; the Dice-rolling style is a per-Game option),
  fail forward (success at a cost), one core roll, tactical but not fiddly.
- **Keep the terminology consistent.** Capitalize game terms (Test, Plunder, Peril, Grit, Wound, Ember,
  Heat, Dread, Spark, Strong success). Don't introduce synonyms.
- **Show the math.** When you propose balance changes, show the expected numbers
  (for example, hit chance at level 1 vs a typical Defense).

## Writing style

- Markdown, using tables for stats. Keep rules text short and in the imperative, addressed to the player as "you".
- Mark placeholders clearly: *(to be written for v0.x)*. **Players read the rules files in the app** (`/library`, VTTER-349), without
  notes written that way: italics and brackets, holding "draft", "provisional", "to be written" or "design note". `*(draft: 25 white)*` shows as (25 white).
- Use relative links between docs.

## Git and Jira

- Default branch `main`. Commit only when the user asks. Branch from an up-to-date `main` and open a PR;
  merging to `main` deploys (the app to Cloudflare, the API to AWS).
- Work is tracked in Jira project **VTTER** (VTT Ember Reach) at morris-heap.atlassian.net.
  Name branches `VTTER-<n>-short-slug`, and mention the VTTER key(s) in commit messages and PR titles.
  (Older history uses the previous project key, KAN.)
- Write commit messages in the imperative and say which rules changed (for example "Rebalance Rifter Grit to 8 + 3/level").

## Always

- **Run a package's checks before you commit a change to it.** [checks.md](.claude/skills/close-work/checks.md) lists them by
  what changed.
- **The Cognito `sub` (`ownerId`) never leaves the API**, and an owner id never comes from a request. Every Game read goes
  through the caller's member pointer. A response is built field by field, never by spreading a stored item.
- **Players and friends are sent only their own view.** The API filters it, never the client.
- **Never rename a CDK construct id** in `infra/lib/data-stack.ts` or `auth-stack.ts`: it replaces the table or deletes every
  account. Run `cdk diff` first and stop if it says replace.
- **AWS:** the project is ember-reach, Region **us-east-2** only, CLI profile `ember-reach`. No AWS keys in `.env`, GitHub or
  code. Saved AWS help level: **LOW** (read [infra/CLAUDE.md](infra/CLAUDE.md) before AWS work).
- **Windows:** run Vitest from a path that starts with an uppercase drive letter (`C:\…`), or every test file that imports a
  local module fails with "Cannot read properties of undefined (reading 'config')".

Locked design decisions (always loaded):

@docs/decisions.md
