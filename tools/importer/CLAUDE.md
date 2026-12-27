# Game set importer (`/tools/importer`)

*Claude Code loads this file when it works with files in this folder. The rules for the whole repo are in the root
[CLAUDE.md](../../CLAUDE.md).*

An internal command-line tool (VTTER-101); nothing it makes ships to players, but the app imports its GameSet checker
and `src/package/`. It catalogs the properties in JSON files, and holds the rules labeled to test the rule format (VTTER-103), plus Emberreach's sheet, terrain and spells written in
it (`coverage/`).
See [tools/importer/README.md](../../tools/importer/README.md). `.github/workflows/importer.yml` checks pull requests.

- Commands (run in `tools/importer/`): `npm test`, `npm run typecheck`, `npm run catalog -- …`, `npm run rules -- …`,
  `npm run gameset -- check | lock | publish`.
  **Run test and typecheck before you commit importer changes**, and after a change to `/data`, the
  [rule format](../../docs/object-model/rule-format.md) or the paper tests.
- **GameSet versions** (`data/gamesets/<id>/versions/<edition>.<patch>.json`) follow [the schema](../../docs/object-model/schema.md),
  which `npm run gameset -- check` enforces in CI. A published version **never changes**: run `npm run gameset -- lock`
  once when you publish one, and commit the file and its lock entry together. A patch never removes, renames, retypes or
  narrows anything, and needs player-facing notes `about` what it changes; anything else is a new edition. Never remove
  a material id from `data/materials.json` that a locked version uses.
- **A version holds the whole game** (VTTER-285, [ADR 0021](../../docs/adr/0021-a-version-holds-the-whole-game.md)): its rules and
  a section for each settings file. `src/gameset/sections.ts` checks the sections with the app's and the API's own readers, so
  give a new part of a section its check in the reader. A new section goes in `SECTIONS` in `schema.ts` and in
  `tools/gameset-guard/sections.mjs`.
- Read only sources marked `approved` in `data-sources.json`. Never commit third-party data (`sources/` and `out/` are
  ignored), and keep it out of the rules, `/data` and the app. Test fixtures are made up.
- The committed labels (`labels/records/`) hold **no third-party rule text**: only our rating and structured rule, with
  the source's license and attribution, and a locator that names the rule, never quotes it. Keep it that way. A change to Emberreach's sampled rules makes
  `npm run rules -- verify` fail, which is expected: the labels are a dated measurement.
- `coverage/` must stay in step with `/data` and the character sheet: `npm test` fails until it does. So must
  `labels/shared/emberreach.json`: every number in it points at the `/data` value it copies (`data`).
- **Shared definitions** (`labels/shared/<game>.json`) hold what each labeled game defines once and its rules read
  ([rule format](../../docs/object-model/rule-format.md#shared-definitions)). A name nothing defines, an effect nothing starts
  and a Property nothing reads are errors. `readBy` (a reader outside the sample) is allowed only for third-party games,
  never for ours or in a version file. Clocks and item uses are live instances: campaign state, never in a GameSet.
  `npm run gameset -- publish` copies a GameSet's shared definitions into a new version file; only our own work.
  A GameSet's rules are drafted in `drafts/<id>.json` (Fissionbreak's is the first, VTTER-133), and its numbers point at
  `/data` (`data/fissionbreak.json`), as Emberreach's do.
- **The package file** (VTTER-323, [format](../../docs/package-format.md)): `src/package/` is the one writer, reader and check, and the app
  uses it too, so it imports nothing from Node and no library. Its limits are `package` in `data/app.json`.
- No code specific to any game. Imported data is parsed as JSON and never runs as code.
