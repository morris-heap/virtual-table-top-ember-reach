# The GameSet schema

One published version of a GameSet, as a JSON file (VTTER-132). The [object model](README.md) says what the objects
are, [the rule format](rule-format.md) and [effects](effects.md) say how rules are written, and this page says what a
GameSet file holds and what the checker refuses. Decisions: [the schema](../decisions/2026-12-03-gameset-schema.md) and
[versions](../decisions/2026-12-03-gameset-versions.md).

The checker is `tools/importer/src/gameset/` (`npm run gameset -- check`, run in CI). It reads data only, never runs a
rule, and takes a parsed object rather than a path, because a GameSet that isn't free will come from the API (ADR 0014,
point 14). The app and API loader imports the same checker.

## Where versions live

| File | Holds |
|---|---|
| `data/gamesets/<id>/versions/<edition>.<patch>.json` | One published version, whole: everything below |
| `data/gamesets/versions.lock.json` | `"<id>@<edition>.<patch>": "<SHA-256>"` for every published version |
| `data/gamesets/<id>/loops.json` | Event loops someone checked always end: `[{ "loop": "…", "why": "…" }]` |
| `data/gamesets/<id>/map.json` | The map's vocabulary (VTTER-127, VTTER-141) |
| `data/gamesets/<id>/sheet.json` | The character sheet: its fields, the rows a hero picks, its maximums as [formulas](formulas.md), what a one-line summary shows what the new character form asks for (VTTER-250), guided creation and the buttons that fill fields in (VTTER-255) or roll for a pick (VTTER-186), which fields are `private` to the character's player (VTTER-233), and its `equipment`: what a character can carry or wear, and how an attack is worked out from it (VTTER-357). Read by `api/src/sheet-definition.ts`, which refuses a file it can't handle. |
| `data/gamesets/<id>/screen.json` | How the app draws and explains that sheet (VTTER-255): the View and Edit layouts and the docked sheet at the table (`play`), from a fixed set of blocks, and the help with its rules links. Its texts are templates over the same formulas. Read by `app/src/engine/sheetScreen.ts`, which refuses a file it can't draw. |
| `data/gamesets/<id>/roller.json` | The check the Test roller rolls (VTTER-251): one die plus inputs against a list of targets, an optional pair of counts that cancel and pick a modifier die, the degrees of result tried in order, and an optional shared pool with its costs. An optional `table` says how the check is called for at a Game's table (VTTER-228): where each input is on the sheet, which of the sheet's own numbers may be rolled by name (`rolls`, VTTER-347), which live properties weigh on it, and what help, groups, contests and tokens do. Read by `app/src/engine/roller.ts`, which refuses a file it can't roll. |
| `data/gamesets/<id>/about.json` | The GameSet's name, its rules version, and the landing page's copy with its example roll (VTTER-251). Read by `app/src/engine/about.ts`. |
| `data/gamesets/<id>/adventure.json` | What an adventure of this game holds (VTTER-248): its levels, what a check may name and a foe's stat block. Optional: `attitudes`, `rests` and `rolls` for play between scenes (VTTER-232). A rest or a roll names an `any-time` action of the version, which the table engine runs on one character. `sceneEnd` says which live properties a scene's end clears, and what to remind the GM of (VTTER-156). |
| `data/gamesets/<id>/library.json` | The ready-made foes and NPCs the adventure editor offers, each list with a search hint (VTTER-252). A foe is written in the stat block of `adventure.json`, plus `levelMin`, `levelMax` and `tags`. Read by `app/src/engine/library.ts`; with no file, the editor offers no library. |
| `data/gamesets/<id>/premade.json` | Pre-made characters a player can copy as their own (VTTER-227): each has an `id`, a one-line `pitch`, an optional `tag` and `portrait` (a picture in `app/public`), its `sheet`, and `adds`, lines put at the end of the sheet's text fields. Read by `app/src/engine/premade.ts`; with no file, the app offers none. |
| `data/gamesets/<id>/rulebook.json` | The rulebook in the app's Library (VTTER-315): the `files` it is built from, in order (a name in `rules/` or a path in `docs/lore/`), what to `omit`, what its cover offers (`note`, `start`, `lookups`), its `blurb` and `colour` on the shelf, and what the other books call it (`called`). Built by `tools/importer/src/gameset/books.ts`; with no file, there is no rulebook. |
| `data/gamesets/<id>/books.json` | The game's other books (VTTER-349), in order: `books`, each with the keys of `rulebook.json`, an `id` that is its address, a `title`, and a `warning` (with its `tag` for the shelf) to read before one with spoilers opens |
| `data/gamesets/<id>/turns.json` | The turn order (VTTER-184), under a version file's keys ([card hands](rule-format.md#card-hands)). Publishing folds it into the rules |
| `data/gamesets/<id>/migrations.json` | What saved data reads as after a rename (VTTER-252): ordered steps over a sheet's fields, foes by old name, and the Attributes a foe may have been saved without. Exact matches only. Read by `api/src/migrate.ts`. |

**The settings files** (every file above but the first three) are where those parts of a game are edited. Publishing
copies each into the version as a section of the same name (`character.json`, `adventure.json`, `tokens.json` and
`combat.json` too, [data/CLAUDE.md](../../data/CLAUDE.md)), and the app and the API read only the version
([ADR 0021](../adr/0021-a-version-holds-the-whole-game.md)). A settings file may point at a value elsewhere
(`"core.json#attributes"` in `data/`, `"./tokens.json#cap"` in its own folder) and may hold `$comment` notes. `check` fails
while one says something its GameSet's newest version doesn't.

## A version file

| Key | Required | What it is |
|---|---|---|
| `gameSet` | yes | The id, matching the folder: `fissionbreak` |
| `version` | yes | `edition.patch`, matching the file name: `0.1.0`. The edition is `0.1`, and players see only that |
| `notes` | yes | Patch notes (below) |
| `retired` | no | `true` on the last patch of a retired edition (below) |
| `playedFrom` | yes | One or more of `adventure`, `scenario` |
| `gm` | yes | `required`, `optional`, `required-unless-solo` or `none` |
| `sides` | yes | `{ "fixed": ["heroes", "foes"] }`, or `{ "from": "scenario", "min": 2 }` |
| `turnOrder` | yes | `side-phases`, `initiative`, `free`, `alternate-entities` or `card-hands` ([card hands](rule-format.md#card-hands)). An `actionEconomy` names the same one |
| `movement` | yes | `hex`, or `hex-facing`: each Entity also faces a hexside, chosen after it moves (VTTER-133) |
| `dice` | yes | `server` (the server rolls) or `device` (the Player's device rolls, for a GameSet that trusts its players) |
| `properties` | no | Game-level Properties, such as a shared pool |
| `groups` | no | Group types and their Properties ([Groups](README.md#groups)) |
| `tables` | no | PropertyTables (below) |
| `map`, `about` | yes | The map's vocabulary, and what the GameSet says about itself ([sections](#sections)) |
| `character`, `adventure`, `sheet`, `screen` | from an adventure | Required when `playedFrom` has `adventure` ([sections](#sections)) |
| `roller`, `library`, `migrations`, `tokens`, `combat`, `table`, `premade`, `rulebook`, `books` | no | [Sections](#sections) a game may do without. A live property that holds tokens needs `tokens` |
| `budgets` | no | Name → a whole number that an action's [`points`](rule-format.md#an-action) are held to. An action over its budget is a warning, never a failure (VTTER-176). A patch needs no note for a change to `points` |
| `events`, `formulas`, `diceChecks`, `effects`, `handlers`, `modifiers`, `conditions`, `actionEconomy`, `actions`, `features` | no | The rules, in [the rule format](rule-format.md) |

Any other key is refused, and so is `uses`: a version is whole and takes nothing from outside. **Editions share no rule
definitions.** A shared definition belongs to one GameSet, and it is copied into each version file when that version is
published, never shared across editions or GameSets.

**Publishing.** `npm run gameset -- publish <id> <edition.patch> <draft.json>` takes a draft version file (the header,
settings, notes and the GameSet's own rules) and copies in `tools/importer/labels/shared/<id>.json`, without its
labels ([shared definitions](rule-format.md#shared-definitions)), the turn order in `turns.json`, and every settings file
with what it points at. It refuses a name in two of them, a source that isn't our own work, a version that is already
published, and a result that fails the check. It writes `data/gamesets/<id>/versions/<edition>.<patch>.json`; then run
`lock`, and `node tools/gameset-guard/shipped.mjs` from the repo root.

### Sections

A section is a part of the game beside its rules, in the shape the app reads (VTTER-285). Each one is checked by the
reader that uses it, in `tools/importer/src/gameset/sections.ts`:

| Section | Checked with |
|---|---|
| `map` | `checkMap` (below), and `app/src/engine/pieceRules.ts` for `pieces` |
| `character` | `api/src/live-props.ts`, and `api/src/game-settings.ts` for `gameSettings` (VTTER-220). A live property's `max` is one of the sheet's maximums, and a setting with the name of a `combat` setup choice has the same options and default |
| `adventure` | Its own shape: levels, what a check may name, and the stat block |
| `sheet`, `screen` | `api/src/sheet-definition.ts` and `app/src/engine/sheetScreen.ts` |
| `roller` | `app/src/engine/roller.ts` |
| `about` | Its own shape, and `app/src/engine/about.ts` for the landing page |
| `library` | The adventure section's stat block |
| `migrations` | Its own shape. Every field it changes is one the sheet or the stat block has |
| `tokens` | `tools/importer/src/gameset/tokens.ts` |
| `combat` | `tools/importer/src/gameset/combat.ts`, against the version's own rules |
| `table` | `api/src/free-throws.ts`: the dice in the table's tray (VTTER-266). `app/src/engine/emptyStage.ts`: the logo and backdrop of a stage with nothing on it (VTTER-260), whose picture must be in `app/public` |
| `premade` | `app/src/engine/premade.ts`, which refuses a sheet the version's own `sheet` wouldn't keep exactly as it is written |
| `rulebook`, `books` | `tools/importer/src/gameset/books.ts`, which refuses a file or heading that isn't there, and a writer's note that readers would see |

Only the newest version of a GameSet is held to this, because it is the one that runs.

### Properties

A Property declaration is `{ "type": …, … }`. Each type takes only its own keys:

| Type | Keys besides `type` | A value is |
|---|---|---|
| `string` | `max` (characters), `options`, `default`, `live` | Text, one of `options` if given |
| `int` | `min`, `max`, `default`, `live` | A whole number in range |
| `boolean` | `default`, `live` | `true` or `false` |
| `reference` | `table` **or** `group`, `default`, `live` | A row id of `table`. A group reference is set during play and never stored here |
| `table` | `table`, `max` (rows), `default`, `live` | A list of row ids of `table` |
| `formula` | `value` | Nothing: it is worked out, never stored |
| `dice` | `default`, `live` | Dice such as `2d6` |
| `pool` | `default`, `live` | Rolled dice kept as their faces, such as `[6, 3, 1]`, to spend one at a time ([dice pools](rule-format.md#dice-pools)) |
| `image`, `audio`, `pdf`, `card` | `default`, `live` | A file name |

`live: true` means table state that belongs to the Game, never to the saved object.

### PropertyTables

`{ "object"?: "entity", "properties": { … }, "rows"?: { "<id>": { "<column>": value } }, "removedWhen"?: formula }`.
Every cell must fit its column. An Entity table's `removedWhen` takes an Entity out of play when it is true, as a wrecked
Frame leaves the battle (VTTER-133). A row must give every column that has no `default`, isn't `live` and isn't a formula. A table with
`"object": "entity"` describes Entities, so its columns are what `self.x`, `target.x` and `actor.x` read.

A table with no `properties` is an **outcome table**, as a `pick` reads: each row names an effect.

A table may declare `instance`: the Properties each **live instance** of a row holds, such as a clock's ticks or a
potion's uses left ([live instances](rule-format.md#live-instances)). Rows are kinds, fixed in the GameSet; instances
are campaign state, made and stored during play (VTTER-133), never in a version file. An int's `min`, `max` and
`default` may be a formula over the row's columns (`"max": "maxUses"`), and one with no default is set when the
instance is made. An instance Property may not share a column's name, and an Entity table has no instances. Ids:
`<table>.instance.<name>`. A patch treats them as saved data: it may not remove, retype or narrow one, and one it adds
needs a default, because live instances don't have it.

A table named `areas` is read by every `area`, so it must have the columns `parameters` (string), `origin` (string) and
`includesOrigin` (boolean) ([areas](rule-format.md#areas)).

### Map and Materials

`map` also has a `label`, a `scale` (a line of text on what a hex is), its `units`, what slow ground costs (`movement`) and how tokens move (`pieces`).
`pieces.enterBlank: false` keeps a player's move out of a hex with nothing drawn on it (VTTER-304); left out, it may enter.
`pieces.measure` (VTTER-372) is the unit distances are written in and how much of it one hex is, such as `{ "unit": "ft", "hex": 5 }`. The `max` of each of
`pieces.ranges`, and the `size` of a circle in `combat.aims`, are in that unit. Left out, they are in hexes.
`units` (VTTER-273) is what a map can be measured in: a list of `{ id, one, label, size, start, max }`, such as `{ "id": "mi", "one": "mile", "label": "miles",
"size": 5280, "start": 1, "max": 1000 }`. A map starts in the first, whose `size` is 1 and which must match `pieces.measure`. `size` is how many of the first one is;
`start` and `max` are how much of it one hex covers on a new map, and at most. A map Property's number may say `measured: true`: it is then in its map's unit, with
`min` and `max` in the first. No type or material may give one. In patch notes a unit is `unit.<id>`, and a patch may not remove one, change its `size` or lower its `max`.
One flag in `pieces.marks` may say `out: true` (VTTER-306): a fight sets it on the token of an Entity its table's `removedWhen` took out of
play, and clears it if the Entity comes back. `pieces.occupancy.out` is what such a token does to its hex: `fills` it (the default), lets a
Move `pass`, or leaves it `free`.
`map.properties` lists the map Properties. A Property's `value.type` is `flag`, `number`, `text`, `enum`, `object` or
`audio` (an https link to an audio file, VTTER-290). A Property's `effect` says what the app does with it: `enter-cost` (entering
costs its `cost`), `blocks-entry`, `blocks-edge` (its value stops `move`, `sight` or `move+sight`), `stops-sight`,
`shelter`, `starts-open`, `secret`, `trap`, `lock`, `patrol` or `modifier`; one with no effect is only read by `terrain()`
(VTTER-133). A `modifier` lists what it changes about whoever is there, in the words of a
[modifier](rule-format.md#modifiers-and-conditions): `{ "on": "cooling", "op": "add", "value": 2 }`, where `on` is a Property
this GameSet declares, `op` is `set`, `add`, `at-least` or `at-most`, and `value` is a number. `map.materials` says what each material does in this GameSet, by role
(`all`, `ground`, `barrier`, `thing`). A material must exist in `data/materials.json`, or bring its own `label` and `look`, and it may
give only a Property marked `material: true`.

`map.types` is the table of map object types (VTTER-141). Each row has an `id`, a `label`, one of the app's six kinds
(`space`, `enclosure`, `route`, `portal`, `static`, `entity`) and, unless it is an Entity, a `material`. It may have `props`,
`covers`, `whenOpen`, how it is placed and drawn, and for an Entity `combat: false` (it never fights) and
`ref: { field, label }` (what it points at). `retired: true` keeps a type for saved maps without offering it.

`map.generators` lists the generators a game offers. Each names one of the app's layouts (`maze`, `chambers` or `rooms`) and
the types, names and materials to build it with; a `rooms` generator also brings its room `plan`. Types and generators are
named in patch notes as `type.<id>` and `generator.<id>`, so a patch can't remove one.

### Names

Every name a rule reads must resolve, or the check fails. It resolves, in this order, to:

1. `roll`, or a local value bound with `as` (a roll's `.total`, `.natural` and `.margin` included); a local that holds
   a live instance is followed by one of its table's columns or instance Properties (`clock.ticks`);
2. `amount`, or a value `apply` hands an effect in `with`, by its name; `condition.<name>`, one handed to a condition;
3. `game.<name>`, a game Property;
4. `self.`, `target.` or `actor.` followed by an Entity Property;
5. a formula, or a table and one of its columns (`sling.aim`);
6. a bare Entity Property, or a game Property.

An Entity Property that is a `reference` or `table` may be followed by one more step, a column of its table or a
Property of its group: `weapon.aim`, `crew.heat`. A formula Property also reads the other Properties of its own table.

## What the checker refuses

| Refusal | Example |
|---|---|
| A missing row | `"default": "boulder"` on a reference to a table with no such row |
| A missing table | `"table": "catapult"`, or `lookup(catapult, 1)` |
| A missing effect, condition or feature | An action whose `effect` is `miss`, with no `miss` defined |
| A missing event | A handler `on` an event the GameSet doesn't list |
| A wrong type | Text in an `int` column, a number below `min`, a word not in `options` |
| An unreadable formula | `max(0, wear -` |
| An effect that applies itself | Directly, or through another effect |
| A name that resolves to nothing | `sling.speed` when `sling` has no `speed` column |
| An effect nothing starts | An effect no action, handler, condition or other effect starts |
| A Property nothing reads | A rule writes `wear`, and no rule, formula or DiceCheck reads it. `readBy` is refused here: only labels may name a reader outside the sample |
| A bad trait or area | A check with the trait `attack` and no `resolution`; `trait:frost` when no check has it; an `area` whose shape isn't a row of `areas`, or with a missing or extra parameter |
| A bad instance | An instance Property whose formula bound reads no column, or named like a column |
| A missing or broken section | No `sheet` in a GameSet played from an adventure, or a screen that shows a field the sheet hasn't got |
| A pointer to another file | `"label": "core.json#name"` in a version |
| An unknown key or setting | `"gm": "sometimes"`, `"lighting": …`, `uses` |
| A bad material | An id not in `data/materials.json`, or one that gives a Property not marked `material` |
| An unapproved event loop | A `changed:x` handler whose effect can change `x`, not listed in `loops.json` |

A handler that can set itself off again with no `when` to stop it is refused outright. One with a `when` is a loop:
someone checks that it always ends, and lists it in `data/gamesets/<id>/loops.json` with why. A listed loop that no
longer exists fails too, so the file stays true.

## Versions

A version is `edition.patch` (`0.6.0`, `0.6.1`). **A campaign runs the latest patch of its edition.** It moves to a new
patch at the start of its next session, with no opt-out for the GM or players, and the client shows that patch's notes
when the session opens. So a patch must never break a saved game.

A patch may fix values and formulas, and add rows, Properties, tables and effects. It may not:

- **remove or rename** anything a version names: a table, row, Property, group, effect, condition, feature, DiceCheck,
  formula, action, event, setting, map Property, material rule or section, or a sheet field, live property, token colour or
  stat block field in one. A rename is a removal and an addition;
- **retype** a Property, or **retarget** a `reference` or `table` Property to another table or group;
- **narrow** a Property: a lower `max`, a higher `min`, a removed `options` entry, or `options` added where there were
  none;
- **add a Property with no `default`** to a table, group or the game that already existed, since saved games don't have
  it.

Anything that needs one of those is a new edition. Each patch is compared with the patch before it.

**Retired editions.** If a change to the checker can only be met by removing something, the edition is retired: its
latest patch is republished as a new patch with `"retired": true`. A retired edition is exempt from the check against
the current schema, the app starts no new campaign on it, and running campaigns keep playing it. The change goes into
a new edition.

Only the latest patch of each edition that isn't retired is checked against the current schema. Older patches need only
keep their hash.

**Locking.** A published version never changes. Whoever publishes one (we do, in the pull request that adds the file)
runs `npm run gameset -- lock` and commits the file and its lock entry together. `lock` adds entries and never rewrites
one. `check` refuses a locked file whose hash changed, a lock entry whose file is gone, and a version file with no lock
entry. The hash ignores line endings, so Windows and Linux checkouts agree. A material id that a locked version uses is
never removed from `data/materials.json`.

### Patch notes

`notes` is a list of `{ "about"?: [ids], "text": "…" }`.

- **Write notes for players, in game terms:** what changed, and how it plays now. "Rivet guns now reach 5 hexes, up
  from 4." Never file terms ("changed `weapon.rivet-gun.range`").
- `about` names what the note covers. The client shows an item's latest note when you hover it, plus notes about
  anything that item reads, so a note about a shared formula shows on every ability that uses it.
- A `.0` patch has nothing before it, so it needs only one general note, such as "First release of this edition."
- **From `.1` on, every item the patch adds or changes needs a note about it**, or about what holds it: a note about
  `frame` covers `frame.flux` and the row `frame.cadmium`.
- An `about` id the version doesn't have is refused.

Ids: a table or group by its name; a Property `<table>.<property>`, `<group>.<property>` or `game.<property>`; a row
`<table>.<row>`; a setting `settings.<name>`; `effect.<name>`, `condition.<name>`, `feature.<name>`, `check.<name>` (a
DiceCheck), `formula.<name>`, `action.<name>`, `event.<name>`; `actionEconomy`, `handlers`, `modifiers`; a map Property
`map.<name>` and a material's rules `material.<id>`; a section `section.<name>`, and what saved data keeps by id in it, such
as `section.sheet.<field>` and `section.character.live.<property>`. A note about `section.map` covers everything on the map.
`screen`, `about` and `migrations` need no note. Two things may not share an id.

## Example

Fissionbreak's weapons and Frames, shortened ([rules](../../rules/fissionbreak.md)):

```json
{
  "gameSet": "fissionbreak",
  "version": "0.1.0",
  "notes": [{ "text": "First release of this edition." }],
  "playedFrom": ["scenario"],
  "gm": "none",
  "sides": { "from": "scenario", "min": 2 },
  "turnOrder": "alternate-entities",
  "movement": "hex",
  "dice": "server",
  "tables": {
    "weapon": {
      "properties": {
        "name":   { "type": "string", "max": 40 },
        "charge": { "type": "int", "min": 1, "max": 6 },
        "range":  { "type": "int", "min": 1 },
        "aim":    { "type": "int" },
        "damage": { "type": "int", "min": 0 }
      },
      "rows": {
        "rivet-gun": { "name": "Rivet gun", "charge": 2, "range": 4, "aim": 2, "damage": 4 }
      }
    },
    "frame": {
      "object": "entity",
      "properties": {
        "name":        { "type": "string", "max": 40 },
        "side":        { "type": "string", "live": true },
        "points":      { "type": "int", "min": 1 },
        "containment": { "type": "int", "min": 1 },
        "flux":        { "type": "int", "min": 0, "default": 0, "live": true },
        "guard":       { "type": "int", "min": 1 },
        "overload":    { "type": "formula", "value": "max(0, flux - containment)" },
        "weapons":     { "type": "table", "table": "weapon", "max": 4 },
        "weapon":      { "type": "reference", "table": "weapon", "live": true }
      }
    }
  },
  "diceChecks": {
    "attack": { "type": "add-and-beat", "dice": "1d10", "add": "weapon.aim", "against": "target.guard" },
    "break":  { "type": "result-bands", "dice": "1d6", "add": "overload", "bands": [[4, "scram"], [6, "breach"], [null, "meltdown"]] }
  }
}
```

An **instance** holds only values, and names the version it uses. Formulas are worked out, never stored:

```json
{ "type": "frame", "gameSet": "fissionbreak", "version": "0.1",
  "values": { "name": "Old Reliable", "points": 5, "containment": 6, "guard": 7, "weapons": ["rivet-gun"] } }
```

An instance names the **edition**, because a campaign always runs that edition's latest patch.
