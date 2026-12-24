# Game set importer

An internal tool (VTTER-101). The **property extractor** (VTTER-102) reads JSON files and writes a catalog of what is in
them, with no code for any one game. It doesn't say what a property means. The **rule labels** (VTTER-103) test how much
of real games' rules the [rule format](../../docs/object-model/rule-format.md) can write, and the **coverage test**
writes whole areas of one GameSet in it. Nothing here reaches players.

The [data source manifest](data-sources.json) lists which data it may read.

## Run it

In `tools/importer/`:

```bash
npm install
npm run catalog -- --source emberreach --source-version 0.4 --downloaded 2026-11-29 \
  --license licenses/emberreach.txt ../../data
```

| Flag | Needed | Meaning |
|---|---|---|
| `--source` | Yes | A source `id` in the manifest |
| `--source-version` | Yes | The version, release or tag of the data you downloaded |
| `--downloaded` | Yes | The download date, `YYYY-MM-DD` |
| `--license` | Yes | A file holding the license as it read on that date |
| `--out` | No | Output folder. The default is `out/` here |

Pass JSON files, folders, or both. A folder means every `.json` file in it.

The run writes `out/<source>/<version>/catalog.json` and a copy of the license beside it. Running the same source and
version again replaces them.

Put third-party downloads in `sources/`. Git ignores `sources/` and `out/`. **Never commit third-party data.**

`npm test` and `npm run typecheck` check the tool.

## The catalog

`source` holds the stamp: id, name, version, license, attribution, download date, URL, conditions, AI training note,
and the license copy with its SHA-256. `files` holds one entry for each input file, with its SHA-256, `groups` and
`properties`.

Paths start at `$`, the whole file. `.name` is a property, `[]` the items of an array and `{}` the records of a map.

| Group field | Meaning |
|---|---|
| `sourceId` | The source the records came from |
| `path`, `kind` | Where the records are, as an `array` or a `map` |
| `records`, `fields` | How many records there are, and the property names found on them |
| `keys` | For a map, the keys folded into `{}` |

| Property field | Meaning |
|---|---|
| `path` | Where it is |
| `types`, `count` | How many values of each type were found |
| `of`, `frequency` | For a named property, how many objects could have had it and the share that did |
| `examples` | Up to 5 different values |
| `allowedValues` | Present when there are at most 12 different values and they repeat |
| `possibleFormula` | Text that may be a rule or formula (`dice`, `modifier`, `arithmetic`), kept as written |

### How it finds maps

A map is an object whose keys are data, such as names. The extractor treats an object as a map when:

- all its values are objects, there are at least two, and they mostly share property names; or
- it holds other properties too, but at least 10 of its entries, and 80% of them, are records that share property names.

This is a guess from the shape of the data, so check it. A map with one record, or with records that share few names,
is listed key by key. Nothing is lost either way: every run fails if a value in the input has no place in the catalog.

`allowedValues` and `possibleFormula` are guesses too. Treat them as things to review.

## Rule labels

250 rules from four sources, rated by the [rubric](../../docs/object-model/rule-format.md#rating). The
[results](../../docs/object-model/rule-format-results.md) say what they show and how far to trust them.

| Path in `labels/` | Holds |
|---|---|
| `sampling.json` | Where each source keeps its rules, how many to take from each category, and the seed |
| `skips.json` | Picks that weren't rules, with the reason |
| `records/<source>.json` | One record a rule: rating, gaps, the rule in the format, license and attribution. No rule text |
| `rolltypes/<source>.json` | Each game's DiceChecks, named and with `traits` and `resolution` |
| `gamesets/<source>.json` | Each game's action economy, or why it has none; its actions, rated; and the choices that build a character |
| `shared/<source>.json` | What each game defines once and its rules read: derived stats, Properties, groups, tables (areas, weapons, hazards, clocks, items), effects. Each entry labeled with its locator and rating; `readBy` for a reader outside the sample (third-party only); `data` pointers into `/data` for our own work ([format](../../docs/object-model/rule-format.md#shared-definitions)) |
| `changelog.md` | Ratings that changed after the spot-check, and why |

| Command | Does | Needs the downloads |
|---|---|---|
| `npm run rules -- validate` | Checks every record, roll type, game set file and shared file, lists event loops, and fails on a name nothing defines, an effect nothing starts or a Property no rule reads, across each game. Warns about a d20 check that adds nothing. `npm test` does the same checks, and that our own shared numbers match `/data` | No |
| `npm run rules -- report` | Prints the counts for both rounds, each spot-check round's disagreements by kind and by game, the shared definitions, and every escape: each `readBy` and each action added to start an effect | No |
| `npm run rules -- sample` | Draws the sample and writes its text to `out/sample/`. Warns about an entry that seems to hold another's title | Yes |
| `npm run rules -- verify` | Checks that each record's source text is unchanged and that no run of 8 words from it is in the record's locator, note or rule | Yes |
| `npm run rules -- convert [source]` | Rebuilds the text the labels were drawn from, out of the downloads, by the steps in `labels/conversions.json` | Yes |
| `npm run rules -- review` | Writes 30 records no person has checked yet, with their text, to `out/review.md` (round 1) or `out/review-<round>.md` | Yes |
| `npm run rules -- merge <folder>` | Joins new ratings to the sample and stamps them | Yes |
| `npm run rules -- actions <game> [kind=name …]` | Builds a character from the game's `choices` (the first rows that fit, unless you name them, as in `calling=Rifter`) and lists its actions on and off its turn, with costs | No |

To record a spot-check, give `merge` a folder with a JSON file such as
`[{ "key": "0016e24a", "reviewed": "disagree", "review": { "round": 2, "kind": "rule", "cause": "both" } }]`. `kind`
says whether the rating was wrong (`rating`) or the rating stood and the rule written for it was wrong (`rule`).
`cause` says why: `labeling` (the format could express it and the record got it wrong), `format` (a later design
changed how it is written) or `both`. Disagreements need a cause from round 2 on; round 1 wasn't split. An agreement
has neither.
`key` is the last part of a record's id. A judgment may also carry `coverage`, `gaps`, `note`, `rule` and `draft`.
Files are applied in name order, so name a later one so it sorts after the earlier ones (`9b` comes after `9`, but `10`
comes before `7`).

In `sampling.json`, a plain text source may give `split` and `splitNext`: an entry also ends at a line matching `split`
whose next line matches `splitNext`. The D&D glossary uses it to end each entry at the title of the next, sampled or not.

### Downloads for the labels

Put these in `sources/`, then run `npm run rules -- convert`. Neither the downloads nor what they become is committed.

| Download into `sources/` | From | `convert` makes |
|---|---|---|
| `dnd-srd-5.2.1/srd.pdf` | [SRD_CC_v5.2.1.pdf](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf) | `plain.txt`, by `pdftotext` with no options (4.00 was used) |
| `dungeon-world-data/repo/` | [Vindexus/DungeonWorldData](https://github.com/Vindexus/DungeonWorldData) at tag 0.0.8 | Nothing: read as JSON |
| `blades-in-the-dark-srd/pages/<page>.html` | Each page listed in `labels/conversions.json`, saved from bladesinthedark.com | `md/<page>.md`, each page's article as Markdown |

Downloaded 2026-11-29. `npm test` rebuilds every sampled section from the downloads, where they are present, and
checks it against the hash in its record; CI has no downloads and skips it. The conversion code (`src/convert.ts`) is
the starting point for reading these sources in later work.

## Coverage test

`coverage/<gameset>/` holds one file for each area: every rule of it in the format, with a rating. A file may declare
its Properties and the lines of a sheet, and is then checked for names nothing declares. The
[results](../../docs/object-model/coverage-test.md) are for Emberreach.

`npm run rules -- coverage` checks the files and prints the counts. It needs no downloads. The tables were first filled
from `/data` by a one-off script that isn't kept: edit the files by hand, and `npm test` says where they disagree with
`/data` or the character sheet. A change to those makes the test fail until the tables follow.

### Finding a game's areas

`npm run rules -- areas <game>` works out what there is to cover from the game's own data. `games/<game>.json` names the
source, its JSON files, and any lists to ignore, each with a reason. An area is a list of objects or names, or an object
whose values are objects of a like shape. Lists with the same names are folded into one.

It prints each area with how many entries `coverage/<game>/` holds, and writes to the ignored `out/areas/`:
`<game>.json`, a table for each area marked `drafted`, and `<game>-missing.md`. To start a game's coverage, copy the
draft to `coverage/<game>/`, then write and rate its rules. **A third-party draft holds the source's content, so never
commit it.**

## GameSet schema

`src/gameset/` checks published GameSet versions against [the schema](../../docs/object-model/schema.md): settings,
Property declarations, PropertyTables, rules, Materials, name resolution, event loops, the hash lock and the patch rules.
It takes parsed objects, so the app and API loader can import it.

| Command | Does | When |
|---|---|---|
| `npm run gameset -- check` | Checks every file in `data/gamesets/<id>/versions/` against `data/gamesets/versions.lock.json`, the patch before it, `data/materials.json` and `data/gamesets/<id>/loops.json`, the latest patch of each edition against the schema, and every section of each GameSet's newest version with the app's and API's own readers. Fails while a settings file isn't published. Exits 1 on a problem. It also prints warnings, which fail nothing, such as an action whose `points` are over its budget. CI runs it | After any change to `data/gamesets/` or `data/materials.json` |
| `npm run gameset -- publish <id> <edition.patch> <draft.json> [--whole]` | Writes `data/gamesets/<id>/versions/<edition>.<patch>.json`, the whole game: a draft, `labels/shared/<id>.json` without the labels, `turns.json` and every settings file (`sheet.json`, `map.json` and the rest) with what they point at copied in. Refuses a third-party source, a name in two of them, an existing version and a result that fails the check | When you publish a version of our own GameSet; then `lock`, and `node tools/gameset-guard/shipped.mjs` from the repo root |
| `npm run gameset -- lock` | Adds a lock entry for each new version file. Never rewrites one | Once, when you publish a version: commit the file and its entry together |

The same name resolution and dead-end checks run on the labels (`npm run rules -- validate`), across each game with its
shared definitions.

**Drafts.** A GameSet's draft lives in `drafts/<id>.json`: its header, settings, notes and rules. Its tables and
constants are in `labels/shared/<id>.json`, each number pointing at `/data`. Fissionbreak's is the first (VTTER-133):
`npm run gameset -- publish fissionbreak 0.1.0 drafts/fissionbreak.json` made `data/gamesets/fissionbreak/versions/0.1.0.json`,
which the app's table engine runs (`app/src/engine/gameset/`). `test/dice-pools.test.ts` checks that the draft and the
published file still agree.

`drafts/emberreach.json` holds Emberreach's combat (VTTER-155): every rule of core rules §2, §5, §6 and §8 that the MVP
plays, but Sparks, Clashes and Oath stories. It needs no labeled shared definitions, so it is published with `--whole`:

```
npm run gameset -- publish emberreach 0.35.24 drafts/emberreach.json --whole
```

It passes the check only with `data/gamesets/emberreach/turns.json` folded in, as publishing does and
`app/src/engine/gameset/emberreach.test.ts` does, and `emberreach-rules.test.ts` holds the published file to the two.

**To change a settings file** (a sheet, a screen, chips): edit it, set the draft's `version` to the next patch and its
`notes` to what changed ([patch notes](../../docs/object-model/schema.md#patch-notes)), then `publish`, `lock` and
`node tools/gameset-guard/shipped.mjs`. Until then the app doesn't have the change and `check` fails. If `main` published
that number first, delete your version file and its lock entry, take `main`'s, and publish the next one.

## Rules the importer enforces

| Rule | Enforced by |
|---|---|
| Refuse any source that is not listed | The run stops before reading data |
| Refuse any source whose status is not `approved` | The same |
| Refuse an approved source whose `attribution` is empty. Copy the publisher's exact credit text first | The same |
| Stamp the output with the source `id`, version, license, attribution and download date, so a source can be removed and a model retrained | One catalog holds one source, and each group names it. Delete `out/<source>/` to remove it |
| Save a copy of the license as it read on the download date | `--license` is required and copied beside the catalog |

The tool can't check that the files you pass really come from the source you name, or that you met its `conditions`.
You do that. Imported data is only parsed as JSON and never runs as code.

## Sources used so far

| Source | Files |
|---|---|
| `emberreach` | This repository's `data/` |
| `dungeon-world-data` | `json/game_data_basic.json` from [Vindexus/DungeonWorldData](https://github.com/Vindexus/DungeonWorldData), tag 0.0.8. For `--license`, join that repository's `LICENSE` and the [Dungeon World license](https://github.com/Sagelt/Dungeon-World/blob/master/LICENSE) into one file |

The rule labels also read `dnd-srd-5.2.1` and `blades-in-the-dark-srd`. Their records are our own rating and structured
rule, with no source text, so they are committed (decided 2026-11-29). Names of rules and of things in them appear in the
records and their locators.

## Why not an off-the-shelf tool

[GenSON](https://pypi.org/project/genson/) builds a JSON Schema from samples, and
[quicktype](https://github.com/glideapps/quicktype) infers types, maps and enums to generate code. Neither documents
reporting how often a property appears, giving example values or flagging formula text, which is most of what the
catalog is for. This comparison used their documentation only (2026-11-29): neither tool was run on our data. The
extractor has no runtime dependencies.

## Changing a source's status

- Read the license text or the publisher's licensing page, not a search summary.
- Update `status`, `url`, `checkedOn` and `evidence` in the same change.
- Meet every entry in `conditions`.

| Status | Meaning |
|---|---|
| `approved` | May be imported once it passes the rules above |
| `hold` | Do not import. A named question is still open |
| `excluded` | Do not import |

## Limits

- `approved` means the license reviewed allows commercial reuse with its conditions. It is not legal advice.
- `not-addressed-in-reviewed-text` means no AI training restriction was seen, not that training is cleared. Get legal review before selling a model or game packages.
- Keep third-party content out of Emberreach's rules, `data/` and app. See the original-content rule in [AGENTS.md](../../AGENTS.md).
