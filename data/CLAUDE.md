# Game data (`/data`) and GameSets

*Claude Code loads this file when it works with files in this folder. The rules for the whole repo are in the root
[CLAUDE.md](../CLAUDE.md).*

The locked rule itself, *GameSets, not code*, is in the root file. This is how each GameSet file works, and what the guard
and the shared files allow.

## What is where

Machine-readable game numbers used by the app and API (`core.json`, `character.json`, `creation.json`, `adventure.json`, `game.json`, `friends.json`, `chat.json`, `map.json`, `materials.json`, `saga.json`, `mythos.json`, the playtest heroes in `pregens.json`, and `foe-renames.json`, which translates saved foes renamed in v0.30), Fissionbreak's numbers (`fissionbreak.json`), each GameSet's settings files in `data/gamesets/<id>/` (published whole in its versions, from which `data/gamesets/shipped.json` and `fights.json` are generated), the product's own settings (`app.json`) and published versions in `data/gamesets/<id>/versions/`, and the built-in adventures in `data/adventures/` (gathered into the generated `data/gamesets/built-ins.json`, for the API only). The built-in maps are `data/maps/<id>.json` (VTTER-225), gathered the same way into `built-in-maps.json`: each names its `gameSet`, is exactly what `parseMap` stores, keeps ids it had before in `formerIds`, and has a name players may see, so no twist goes in it. Must match the rules files

## GameSet files and the guard

- Each GameSet lists its own words and the `/data` files that hold its rules in `data/gamesets/<id>/glossary.json`
  (plus its `character.json` properties). A new GameSet brings one. `idsFrom` adds its map type and property ids, which count only
  as a quoted string or after a dot; `common` skips a word everywhere and `commonIn` only in the files it names.
- **The app and the API read a GameSet only from its newest published version** (VTTER-285, [ADR 0021](../docs/adr/0021-a-version-holds-the-whole-game.md)),
  through the generated `data/gamesets/shipped.json` and `fights.json`, never one by name. The settings files below are where a
  section is edited. **After changing one, publish a patch:** the steps are under "To change a settings file" in
  [tools/importer/README.md](../tools/importer/README.md). `npm run gameset -- check` fails until you do.
- `adventure.json` (VTTER-248) says what a scene check may name and lists the foe stat block's fields;
  its `"file.json#path"` pointers are read at any depth, as `character.json`'s, `sheet.json`'s and `screen.json`'s are.
  Three optional parts are for play between scenes (VTTER-232): `attitudes` (the ladder, where an NPC and a foe start, and from which step someone may
  fight for a character), `rests` (what the GM may offer: the engine's action and what it needs) and `rolls` (what a character may roll by itself). Leave
  one out and the app has none of it. How an ally's stat block becomes a fighter is `allies` in `combat.json`. An adventure's own `counters`, such as a
  danger drawing near, are in its file in `data/adventures/`, and `rests` and `sceneEnd` in one say how far each rest and each scene's end move it.
  Its own `prompts` (VTTER-231) are rules shown when they matter: `when` names its scenes, counters and foes, and the GameSet's conditions and values.
  `sceneEnd` (VTTER-156) is what lasts a scene: `clears` empties a live property (`true`) or takes named options out of one, and `help` reminds the GM of the rest.
- **`sparks.json`** (VTTER-186) is Emberreach's Sparks, from `rules/sparks.md`: each one's texts, the stages and the roll. `sheet.json` points at it, and
  `app/src/engine/sparks.test.ts` holds it to the catalogue. What a Spark does in a fight is an effect in the version's rules: every Trick, Technique and Feat has one (VTTER-359).
- **`callings.json`** (VTTER-177) is Emberreach's Callings; its `sheet.json` points the pick at it ("./callings.json#callings").
- **`equipment.json`** (VTTER-357) is Emberreach's weapons, armor, shield and attack spells (§7.1, §7.2, §5.3), with what each property says. `sheet.json`'s `equipment` and `combat.json` point at it.
  Its rows' ids, and the ids of the tables and grips in `sheet.json`, are stored on characters: never rename or remove one.
- **`sheet.json`** (VTTER-250) is a GameSet's character sheet: its fields by a fixed set of types, the rows a character picks,
  its maximums as formulas, the fields a one-line summary shows (everyone at a Game's table sees those) and what the new
  character form asks for. `api/src/sheet-definition.ts` reads it, and `parseSheet(body, gameSet)` rebuilds a sheet from
  it. A field's `id` is its stored attribute, so never rename one. `"kept"` names a maximum, or is a number (VTTER-358): only a Game changes that field, and `parseSheet` reads it as that
  whatever is sent, so no input or button may fill it. `"private": true` keeps a field for its owner when the table reads the sheet (VTTER-233). Its `guide` (point-buy, rank budget, steps, what a pick
  changes and offers) and `actions` (buttons that fill fields in) are read by the app only. Its `equipment` (VTTER-357) says what a character can carry or wear, and how
  an attack is worked out from it: leave it out and there is none.
- **`screen.json`** (VTTER-255) is how that sheet looks and explains itself: the View and Edit layouts from a fixed set of
  blocks, the docked sheet at the table (`play`, VTTER-261, whose numbers every member of a Game is sent, so never a private field; a `group` there may `fold`), and the "?" help, whose `rule` names a section of the GameSet's rulebook by its address there (VTTER-316; the check refuses one that isn't there). `app/src/engine/sheetScreen.ts` reads and checks both files when they
  load. Change the sheet's wording, layout or help there, not in `app/src/characters/`, which names no field. A `rows` block's `add` fills a new entry in from a table (VTTER-178). A new kind of
  block is a code change that every GameSet can then use.
- **`tokens.json`** (VTTER-217) is the rules of a live `tokens` property, with all their numbers, words and tints: the colours, cap, bag, session draw, gaining, spending, bets, All
  in, the pot and its gambles, and the menus of tokens held apart. The pot (`pot`) is a table `count`, `tokens`, or absent. `total` names what every character holds together, shown beside the pot. A `gain` is drawn at random (`id`, `count`) or is one of a `colour`; a `spend` item
  costs one token of a `colour`, or of one worth more, or tokens worth a `cost` (VTTER-369). `potRules` says
  what a pot of tokens draws (`each` for every character, or one `per` so many), gains and pays for by colour; `award` and `crewAllIn` are optional (VTTER-281). A value written `"./file.json#path"` is read from the same GameSet folder, so `character.json`
  and `sheet.json` point here. `npm run gameset -- check` checks the file. `api/src/tokens.ts` runs them for the live table and the
  Test roller. What a bet does on the roller's check is `bets` in `roller.json`. A carried value is on the character record
  under `carried`, set only by the write-back.
- **`roller.json`** (VTTER-251) is the check the Test roller rolls: its die, inputs, modifier dice, targets, degrees of
  result and what a bet does, read by `app/src/engine/roller.ts` and rolled by `dice.ts`. Its `table` part (VTTER-228) is the same check at a Game's table: which
  sheet fields it adds, the sheet's other rolls the GM may call for by name (`rolls`, VTTER-347), what weighs on it, help, groups, contests, and what tokens buy. Leave `table` out and the GM can't call for one. **`about.json`** is the GameSet's
  name, rules version and landing page: its copy, and with `landing.dive` the 3D scene it scrolls through (VTTER-321); the landing page shows the default GameSet's. It also holds what the list of games at the top left shows (VTTER-343): `tagline`, `icon` (a picture in
  `app/public`), `look` (its own colours per theme, named in `LOOK_COLOURS`) and `offered`, which puts it on the list: set it only once the game can be played. The advice on party size is
  `party` in `character.json`.
- **`map.json`** (VTTER-141) is a GameSet's map vocabulary: its object types (each of one of the app's six kinds), properties and
  what each does (an effect kind, `modifier` included), what its materials do, its Entity types (`combat`, `ref`) and the
  generators it offers, the Dungeon's room plan included, and its `pieces` (VTTER-112: range bands, the unit they are written in and how much of it a hex is (`measure`, VTTER-372), whether tokens share a hex, whether a player may enter a blank one (`enterBlank`), how near a player's character must be to work a door and what trying its lock is called (`doors`, VTTER-209), the sheet value a
  character moves by and the marks a token can carry, one of which may say its token is `out` of play (VTTER-306); without it a stage map shows no tokens). `typeDef` and the rest take the map's GameSet as an argument: pass it, never assume one.
  Give a type a `texture` or `symbol` the app has, or neither, and it is drawn like its material. **Never remove or rename a type id**, because
  saved maps use it: mark it `retired`. `app/src/engine/mapGolden.test.ts` holds each seed to the map it has always made.
- **`units` in `map.json`** (VTTER-273, [schema](../docs/object-model/schema.md#map-and-materials)) is what a map can be measured in. The first must match `pieces.measure`. A property's
  number with `measured: true` is in its map's unit: read its bounds with `boundsOn` (`app/src/engine/mapUnits.ts`), never straight from the file.
- **`setBy: "gm"`** on a live property in `character.json` (VTTER-374) keeps its player from setting it; the rules and the GM still do.
- **`gameSettings` in `character.json`** (VTTER-220) is what the GM picks for a whole Game, such as Emberreach's GM style: a label, help,
  options, a default, and `shows`, the sheet's derived numbers an option adds at the table. `anyTime` lets it change during a fight, and `targets` lists the options that show players the number to meet (VTTER-333). `api/src/game-settings.ts` reads it. A
  `combat.json` setup choice with the same name uses the Game's value. Leave it out and a Game of that GameSet has no settings.
- **`turns.json`** (VTTER-184) is a GameSet's turn order, which publishing folds into the version's rules: `turnOrder`, and
  for `card-hands` the deck, draw, sleeves, shared hands and hand rules, under the version file's own keys. The table
  engine takes the turn order from it, never from the GameSet's id, and a GameSet needn't have one.
  `npm run gameset -- check` holds it to the version checks.
- **`table.json`** (VTTER-266) is what the game puts on the table screen: `dice`, the kinds in the tray members throw freely (leave it out
  and a Game has no tray), and `empty` (VTTER-260), the logo and backdrop the stage shows while nothing is on it. The logo is a picture in
  `app/public/gamesets/<id>/`, and `npm run gameset -- check` fails if it isn't there. Whatever `empty` leaves out is the app's own, `emptyStage` in `app.json`.
- **`premade.json`** (VTTER-227) is the pre-made characters a player can copy as their own: a pitch and tag for the list, and a `sheet`
  (Emberreach's point at `data/pregens.json`) with lines it `adds` to a text field, such as a Spark in the notes. `app/src/engine/premade.ts` reads it.
  Leave it out and the app offers none.
- **`rulebook.json`** (VTTER-315) is the rulebook in the app's Library: which files it is made of, in what order (`files`), and what its readers don't get (`omit`), with the
  cover's cards (`start`) and shortcuts (`lookups`). **`books.json`** (VTTER-349) lists the GameSet's other books, each with the same keys, an `id`, a `title`, and a
  `warning` if it has spoilers. They hold addresses, never the text: `<chapter>/<section>` from the headings, so **renaming a heading named here, or in `screen.json`'s help, means
  changing it there** and publishing. `npm run gameset -- check` refuses one that isn't there, and a writer's note readers would see. Leave a file out and there is no such book.
- **`combat.json`** (VTTER-36, [ADR 0020](../docs/adr/0020-fights-on-the-live-table.md)) is how a Game's characters and an
  adventure's foes become a fight the table engine runs in the API. It covers how a sheet
  and a stat block fill a row, which live values follow which Entity values, the setup, what the GM sets by hand, when an
  attack waits for its target's player, which actions are the GM's alone (`gmActions`), which need every other player's yes first (`agree`, VTTER-374), what can be used `once` an adventure, what the tracker shows, how a card is said and drawn (`labels.cards`), the names and colours of dice that stand out (`labels.dice`, for a roll step's `look`), and the words for how a roll came out (`labels.degrees`, for a `note` step's `degree`). `shipped.mjs` puts it, with its version's rules, into
  `data/gamesets/fights.json`, which the API imports, and the app only as a lazy chunk for the sheet's practice roll. VTTER-89 added three parts:
  `characters.attacks` (how each attack written on a sheet becomes a weapon row; the sheet's numbers win, with a warning; `linked` finds the row of one made from equipment), `correct` (values
  the GM may put right) and `practice` (the roll a player tries from the sheet; `game` is what the Game holds for it, such as an empty bag). `npm run gameset -- check` checks it. **`aims`** (VTTER-240) says how
  far each action goes and the area it covers: a `burst` (a circle of a `size`), `around` its user, or a `line` or a `cone` (of an `angle`) from its user (VTTER-372), or a `strip` (a wall: its `size` is its length, and `stays` says what it `does`, to `only` whom and for how many `rounds`). Sizes are in the map's `measure`, never hexes. An action left out is never held to a range. `arrivals` (VTTER-353) says whether
  someone added to a fight acts from the `next-round`, as when it is left out, or in `this-round`. `byItself` (VTTER-360) says what happens with nobody pressing anything: `rounds` end once spent, `turns` start as their card is played (with several to act on it, someone picks who goes first), the fight ends (`end`), and `draws` says for each Side whether
  its hands are drawn `always` or by each player's `choice`; what it leaves out is done by hand. `turns` says what a
  turn has to spend, which ends it once nothing left can be used, the any-time actions it waits for or shows beside a target, and the action a
  token's move or a try at a lock takes (VTTER-310, VTTER-307, VTTER-209); without it a turn is ended by hand. Its `groups` head the list of
  what a turn can do, `needs` words why something can't be done now, and a spend that is `extra` never keeps a turn open (VTTER-354). What fails
  for a reason not in `needs` isn't listed, so never write one that gives a foe away. `labels.actions` is a line on what an action does, and its `name` where its id says it badly. In `show`, `has` names a value of the fighter's own that must hold
  something for a line to appear, and `once` a yes or no after which a `gmOnly` one is everyone's (VTTER-370). A GameSet without `combat.json` has no fights.
- **`consistency.json`** (VTTER-39) is what the rules check holds a GameSet's documents to: the numbers that must match the data, and the
  words it has retired ([format](../tools/rules-check/README.md)). It isn't published, so changing it needs no patch.
- **`library.json`** (VTTER-252) is the ready-made foes and NPCs the adventure editor offers, read by `app/src/engine/library.ts`.
  Its `adds` gives a foe more of the stat block's fields by its id, such as a Boss's counter (VTTER-370): put a new field there, never in the shared `data/bestiary.json`.
  **`migrations.json`** is what saved characters, foes and map references read as after a rename, applied by `api/src/migrate.ts`
  on every read and save. When a catalogue name or text changes, add the old one there, not in code.
- **Say character, never hero** (VTTER-253, [decision](../docs/decisions/2026-12-19-characters-not-heroes.md)): a character is a sheet, a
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
