### 2026-12-03 — Shared definitions, named checks and live instances (VTTER-132)

**In short:** Each labeled game defines once what its rules read (`labels/shared/`), copied into a version on publish. Derived stats are creature formula Properties (`actor.spellDc`). Checks carry `traits` and a `resolution`; `trait:<name>` matches them. Areas, weapons, hazards and items are tables; clocks and item uses are live instances, campaign state. Unresolved names, unstarted effects and unread Properties are errors; `readBy` only in third-party labels, stale fails. Our own shared numbers point at `/data`. No game's rules change.

**Decision:** Format and checker design for GameSets and the labeled rules. No game's rules change: Emberreach stays at
v0.6. This builds design round 2, sections 3.1 to 3.4 and 3.9 to 3.11 ([design-round2.md](../object-model/design-round2.md)),
on the [GameSet schema](2026-12-03-gameset-schema.md) and [versions](2026-12-03-gameset-versions.md). The details are in
[rule-format.md](../object-model/rule-format.md#shared-definitions) and [schema.md](../object-model/schema.md).

1. **Define once, refer by name.** Each labeled game has `tools/importer/labels/shared/<game>.json`: the Properties,
   group types, formulas, tables, effects and conditions its rules read. Each entry is labeled like a record (`locator`,
   `coverage`, `gaps`) and stays out of the sample's numbers. Shared definitions belong to one GameSet only, and
   `npm run gameset -- publish` copies them, without their labels, into a version file. Only our own work is published.
2. **Derived stats are formula Properties of the creature** (`object: "entity"`), read as `actor.<name>` or
   `target.<name>` (`actor.spellDc`, `target.ac`). Game `formulas` hold only values that belong to no one creature.
3. **Named checks** carry `traits` (such as `attack`, `melee`, `spell`, `save`) and a `resolution` (`attack-roll` or
   `save`), which a check with the `attack` or `save` trait must have. A modifier on `trait:<name>`, and a handler on
   `rolled:trait:<name>`, act on every roll of a check with that trait. A trait no check has is refused. A save's DC
   and an ability check's bonus are local values the rule binds before the roll (`dc`, `bonus`).
4. **Areas** are rows of an `areas` table with the columns `parameters` (names separated by spaces), `origin` and
   `includesOrigin`. An action or a `roll` or `apply` step gives `area: { shape, from, …parameters }`, and the checker
   refuses an unknown shape or a missing or extra parameter. A game with no `areas` table has no shapes.
5. **Weapons** are a table whose rows give the damage die and attribute. A roll may name a `dice` Property, so damage
   rolls `weapon.damageDie`.
6. **Kinds and live instances.** A GameSet table is an immutable definition of kinds. A table may declare `instance`:
   the Properties each live instance of a row holds (a clock's ticks, an item's uses left). An int's bound or default
   may be a formula over the row's columns; one with no default is set when the instance is made. Instances are
   campaign state, made and stored at runtime (VTTER-133). A rule reaches one through a local: `ask … from: <table>`,
   or an action's `instance: { table, as }`. A patch treats instance Properties as saved data: removing, retyping or
   narrowing one is refused, and one it adds needs a default.
7. **Dead ends are errors.** A name nothing defines, an effect nothing starts and a Property a rule writes that nothing
   reads are refused, in the labels and in a GameSet version. A labeled third-party game may name the rule outside the
   sample that reads a Property (`readBy: "<locator>"`). `readBy` is refused in a version file and in our own work, and
   it fails as stale once a sampled rule reads the Property. An action added only so an effect has a starter carries
   `added: { locator, rating }`. The report lists both, so VTTER-147 can drive the `readBy` count down.
8. **Our own numbers can't drift.** Every number but 0 in an "Our own work" shared file (and every text with a digit
   that isn't a formula of 0s and 1s) points at the `/data` value it copies (`"data": { "<path>": "core.json#momentum.cap" }`).
   `npm test` fails when one differs, has no pointer, or the pointer is stale. `labels/shared/emberreach.json` joins
   the ripple check.

**Why:** Round 2 of the spot-check found the same names (`spellDc`, `target.ac`) undefined in many records and the same
attack or save written by hand again and again (design round 2, section 3). Defining them once lets the checker resolve
every name, so the warnings PR 1 left could become errors. Clocks and item uses are state, so keeping them out of the
immutable GameSet is the only way a patch can't break a running campaign.

**Affects:** `tools/importer/labels/shared/` (new), `labels/rolltypes/`, `labels/gamesets/`, `labels/records/` (the
relabel, in `labels/changelog.md`), `tools/importer/src/`, `docs/object-model/rule-format.md`, `schema.md`,
`design-round2.md`, `rule-format-results.md`, `tools/importer/README.md`, CLAUDE.md, `.claude/skills/change-rule/SKILL.md`.
