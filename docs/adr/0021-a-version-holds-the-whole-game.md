# ADR 0021: A published version holds the whole game

- **Status:** Accepted (2026-12-22)
- **Jira:** VTTER-285, in VTTER-140. Builds on [ADR 0014](0014-gamesets-and-property-tables.md) and
  [versions](../decisions/2026-12-03-gameset-versions.md). Changes how [ADR 0020](0020-fights-on-the-live-table.md) finds a
  GameSet's fights.

## Context

A GameSet was split in two. Its version file held the combat rules, checked, versioned and locked. The settings files
beside it (`sheet.json`, `map.json`, `tokens.json` and the rest) held everything else, and the app read those directly.
So an edit to one changed running Games with no patch and no notes, the files pointed at Emberreach's data in `data/`,
and the importer's check missed mistakes in seven of them. The importer has to be able to bring in a whole game.

## Decision

- **A version has a section for every part of the game beside its rules:** `map`, `character`, `adventure`, `sheet`,
  `screen`, `roller`, `about`, `library`, `migrations`, `tokens` and `combat`. The turn order was already in its rules.
- **The settings files stay as where a section is edited**, until each one's own ticket turns it into tables.
  `npm run gameset -- publish` gathers them (`tools/gameset-guard/sections.mjs`), reads every pointer and leaves out the
  notes to editors, so a version points at nothing outside itself.
- **The app and the API read only published versions.** `shipped.mjs` builds `shipped.json` and `fights.json` from each
  GameSet's newest version. They stay two files so the app's bundle doesn't load the fight rules until they are needed.
- **A changed settings file fails the check until it is published in a patch.** So what is merged is what runs.
- **One check for every section,** `tools/importer/src/gameset/sections.ts`, which runs the app's and the API's own readers.
  It is apart from `checkDefinition`, because the app loads that and the readers import from it. It holds the newest
  version of each GameSet, the one that runs. `map` and `about` are required, and a GameSet played from an adventure needs
  `character`, `adventure`, `sheet` and `screen` too.
- **A patch may not remove** a section, or what saved data keeps by its id: a sheet field, a live property, a token
  colour, a stat block field or a map type. A changed section needs a patch note, except `screen`, `about` and
  `migrations`, which are layout, wording and upkeep.

## Consequences

- Changing a sheet, a screen or a chip now means publishing a patch, even for wording. Before, saving the file was enough.
- Two branches that each publish the same patch number conflict. The second one to merge publishes the next number.
- A version file of Emberreach is about 440 KB, and each patch adds one to the repo. The app's bundle doesn't grow,
  because it loads only the newest version's parts.
- A Game still records its GameSet and not its edition, so every Game runs the newest version. Pinning an edition has to
  come before a second edition is published while Games run the first.
