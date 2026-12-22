### 2026-12-03 — The GameSet schema, and checking GameSets in CI (VTTER-132)

**In short:** A version file is whole (no `uses`). New settings `turnOrder: alternate-entities` and `dice: server \| device`. The checker refuses missing rows, tables, effects and events, wrong types, unreadable formulas, self-applying effects and bad materials. Every name must resolve. Event loops need an approval with why. The loader imports the checker.

**Decision:** Product design for GameSets. No game's rules change: Emberreach stays at **v0.6** and Fissionbreak at
**v0.1**. The draft JSON shape of [ADR 0014](../adr/0014-gamesets-and-property-tables.md) becomes a schema, written in
[schema.md](../object-model/schema.md), with a checker in `tools/importer/src/gameset/` that CI runs
(`npm run gameset -- check`). How versions are numbered and changed is its own decision,
[2026-12-03 versions](2026-12-03-gameset-versions.md).

1. **A version file is whole.** It holds the settings, the Property declarations, the PropertyTables, the rules in the
   [rule format](../object-model/rule-format.md) and the map's Materials. It takes nothing from outside, so `uses` is
   refused there.
2. **Settings.** `playedFrom`, `gm`, `sides`, `turnOrder`, `movement` and `dice`, each from the options the app has
   built. Two are new:
   - **`turnOrder: alternate-entities`**: Sides take turns activating one Entity each (Fissionbreak §2). It joins
     `side-phases`, `initiative` and `free`. An `actionEconomy` names the same turn order as the GameSet.
   - **`dice: server | device`**: who rolls. `server` for battles (ADR 0014, point 8), `device` for a GameSet that trusts
     its players. Emberreach is `device`, Fissionbreak `server`.
3. **Property types** are those of the [object model](../object-model/README.md#building-blocks), and each takes only its
   own keys (`min`, `max`, `options`, `default`, `live`, `table`, `group`, `value`). A row must fit its columns, and give
   every column that has no default and isn't live or a formula.
4. **The checker refuses** missing rows, tables, effects, conditions, features and events; wrong types and values out of
   range; unreadable formulas; effects that apply themselves; unknown keys and settings; a material not in
   `data/materials.json`, or one that gives a Property not marked `material`; and an Entity Property named after a group
   type that isn't the reference joining it ([Groups](2026-12-03-groups.md), point 3).
5. **Every name a rule reads must resolve** (design round 2, section 3.1) to a local value, a value a condition carries,
   a formula, a table column, a game Property or an Entity Property, following one reference or table Property. An
   unresolved name is an **error** in a GameSet. In the labeled records it stays a warning per game until their shared
   definitions arrive (VTTER-132, part 2).
6. **Event loops need approval.** A `changed:x` handler that can change `x` again is refused outright with no `when`.
   With one, it is a loop that someone must check always ends and list in `data/gamesets/<id>/loops.json` with why. An
   unlisted loop fails the check, and so does a listed one that no longer exists.
7. **The app and API loader imports this checker.** It isn't ported, so there is one schema.

**Why:**
- ADR 0014 needs a GameSet that only we make to be checked before it ships, because the app runs its rules with no code
  of its own (points 3 and 12). VTTER-133 and VTTER-141 build on the schema.
- An unresolved name is a rule that silently reads nothing. In a GameSet nothing can stand in for it.
- A loop with a stopping `when` may still run to the step limit. A person reading it once, with the reason written down,
  costs little and keeps the list honest.
- Two settings existed only in prose ("Dice: trusted device", Fissionbreak's activations), and a checker needs names.

**Affects:** docs/object-model/ (schema.md new, README.md, design-round2.md), docs/adr/0014 (status note),
tools/importer (src/gameset/, src/rules/check.ts, src/rules/records.ts, src/rules/cli.ts, tests, README),
data/gamesets/versions.lock.json (new, empty), .github/workflows/importer.yml, CLAUDE.md. No rules text and no game
numbers change.
