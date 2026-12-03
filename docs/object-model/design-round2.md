# VTTER-103 follow-up: design update from the round 2 spot-check

Written by the user on 2026-12-02 from the second spot-check of [the rule format](rule-format.md) (VTTER-146). Results:
[after spot-check round 2](rule-format-results.md#after-spot-check-round-2). The design is split across VTTER-131
(section 2 and granting a feature), VTTER-132 (sections 3.1 to 3.4 and 3.9 to 3.11), VTTER-147 (sections 3.5 to 3.8)
and VTTER-148 (section 4, the page-layout fixes).

**Decided since (2026-12-02):**

- 2026-12-03 (VTTER-131): sections 2.1 to 2.5 and granting a feature are settled in the
  [decision](../decisions/2026-12-03-gameset-effect-rules.md) and written into [the rule format](rule-format.md). A
  change to a roll that already happened (2.4) is an off-turn action on `rolled:<check>`, so it is no longer the
  `interrupt` gap. The checker enforces sections 2.1 to 2.5, and all 250 records were relabeled to pass it
  ([results](rule-format-results.md#after-the-format-was-settled-vtter-131)).
- `effects` keeps its name; rule-format.md will say plainly what an effect is (section 2.1).
- An action lives in the record of the rule that grants it. GameSet files keep only the action economy and the basic
  actions, and the review sheet shows the actions a record grants. #11 and #23 are fixed that way (section 2.2).
- Unread-Property and untriggered-effect checks are warnings until names resolve in VTTER-132 (sections 2.1, 2.2).
  *2026-12-03 (VTTER-132, part 1):* the name resolution of section 3.1 is built ([schema.md](schema.md#names)). It is an
  error in a GameSet, and `npm run rules -- validate` lists each labeled game's unresolved names as a warning. Part 2
  adds the shared definitions of sections 3.1 to 3.4 and 3.9 to 3.11, relabels the records, and turns these warnings
  into errors.
  *2026-12-03 (VTTER-132, part 2):* done. Sections 3.1 to 3.4 and 3.9 to 3.11 are in `tools/importer/labels/shared/`
  and the [rule format](rule-format.md#shared-definitions); the [decision](../decisions/2026-12-03-shared-definitions.md)
  adds live instances for clocks and item uses. Unresolved names, unstarted effects and unread Properties are errors,
  and all 250 records pass ([results](rule-format-results.md#after-shared-definitions-vtter-132)).
- "Area attack" is the app's general category, but each game's checks use that game's own traits: a D&D breath weapon
  has `area` and `save`, not `attack`. `resolution` stays separate from traits (section 3.2).
- Shared definitions cover only what the 250 sampled records refer to, in `tools/importer/labels/shared/`, and stay
  out of the sample's numbers. Full tables for the app are generated locally from the downloads and never committed
  (section 3). Shared definitions belong to one GameSet only, and are copied into each version file when it is
  published, never shared across editions or GameSets ([versions](../decisions/2026-12-03-gameset-versions.md)).
- #15 is a format change only, so round 2 has 20 labeling errors and 4 format-only disagreements (section 1).

The review sheet and the other `out/` files named below hold third-party text and are not committed. The record
numbers refer to these records:

| # | Record | # | Record | # | Record |
|---|---|---|---|---|---|
| 1 | `dungeon-world-data:moves:131a736d` | 11 | `emberreach:callings:0c07e387` | 21 | `dungeon-world-data:moves:15acfe62` |
| 2 | `dnd-srd-5.2.1:spells:0016e24a` | 12 | `emberreach:core:30cb9cd2` | 22 | `emberreach:magic:6fa543ab` |
| 3 | `emberreach:gear-and-story:28f1e1f1` | 13 | `dnd-srd-5.2.1:glossary:19123f1b` | 23 | `emberreach:callings:6280df80` |
| 4 | `dnd-srd-5.2.1:class-features:00ed9c82` | 14 | `dnd-srd-5.2.1:feats:6055e49f` | 24 | `blades-in-the-dark-srd:downtime-and-crew:02f4a789` |
| 5 | `blades-in-the-dark-srd:core-procedures:0110039b` | 15 | `dnd-srd-5.2.1:glossary:35f2a68f` | 25 | `blades-in-the-dark-srd:core-procedures:03de03d9` |
| 6 | `dnd-srd-5.2.1:class-features:0134ec72` | 16 | `dnd-srd-5.2.1:class-features:0912c93b` | 26 | `dnd-srd-5.2.1:class-features:02b802f3` |
| 7 | `dnd-srd-5.2.1:monster-traits:009f24fe` | 17 | `dnd-srd-5.2.1:spells:016bb83c` | 27 | `emberreach:callings:4d1ae173` |
| 8 | `blades-in-the-dark-srd:downtime-and-crew:0b76856c` | 18 | `dungeon-world-data:moves:32b244d8` | 28 | `blades-in-the-dark-srd:core-procedures:1f633902` |
| 9 | `blades-in-the-dark-srd:core-procedures:1a169352` | 19 | `blades-in-the-dark-srd:abilities:6754a82b` | 29 | `dungeon-world-data:moves:2345ce32` |
| 10 | `blades-in-the-dark-srd:core-procedures:024e266f` | 20 | `emberreach:combat:251f81e3` | 30 | `dnd-srd-5.2.1:magic-items:05be64b7` |

---

This update comes from my review of out/review-2.md (30 records, none from round 1). My marks and notes are in that
file. This document turns them into project-wide changes. Read it with docs/object-model/rule-format.md, ADR 0015 and
out/handoff.md.

## How to work

- **Plan first.** Before changing anything, record the round 2 results (section 1), then give me a plan: the order
  of the work, and how you would split it into tickets or phases. This is a large redesign; propose phases rather
  than doing it all in one branch.
- **Examples show structure, not syntax.** JSON in this document and in review-2.md shows what I mean. Follow
  rule-format.md for field names and extend the format deliberately where it lacks something. Values I marked as
  placeholders must come from the source or be recorded as a gap. Never invent a cost, range or number.
- **No third-party text** in commits, notes, locators, changelogs or fixtures. Locators name rules, never quote them.
- **Descriptive names** for `as` values (`attackRoll`, `saveRoll`, `damage`, `choice`, `healing`), not single letters.
- **Fix patterns, not samples.** Every fix below applies to all 250 records, not only the sampled ones.
- Do not merge PR #78 or start round 3 until I approve the plan.

## 1. Record round 2 results

My marks: 24 of 30 disagreed (80%). Agree: #1, #10, #12, #18, #21, #30.

- Wrong rating (6): #4, #6, #26 (full → partial), #8 (partial → manual), #13 (manual → partial), #27 (full → partial
  with rule-change unless `crucible` reads `held`; confirm).
- Wrong rule (18): #2, #3, #5, #7, #9, #11, #14, #15, #16, #17, #19, #20, #22, #23, #24, #25, #28, #29.

Add round 2 to the results table by type and by game. Then add one more split, because the rate mixes two different
things:

- **Labeling error:** the format could express it, and the record got it wrong (for example #17's Poisoned bug, #24's
  coin target).
- **Format change:** the record was reasonable for the format as it stood, but the design below changes how it should
  be written (for example classes and progression, talents tables, hazards).

Report both counts. The labeling-error rate is the measure of label quality; the format-change count shows how much
the design moved.

## 2. Core concepts in the format

### 2.1 Actions, effects and setup choices

`effects` are only named lists of steps. Make the difference explicit in rule-format.md, and consider renaming
`effects` to `procedures`, or document clearly that an effect is not necessarily something that happens to a target.

- An **action** is something a creature chooses to do, with a cost. It lives under `actions` and runs an effect.
- An **effect** is the steps that run: rolls, changes to Properties, conditions applied to targets.
- Effects are triggered by an **action**, an **event** (through a handler), a **condition**, or **another effect**.
- A **setup choice** (a kit's weapon, a background, a subclass, a feat's ability increase) is data for the character
  generator: a table column of options or a handler on character creation or level-up. It is not an action.

Checker: flag an effect that no action, handler, condition, other effect or `uses` triggers. It never runs, or an
action is missing (#3's bandage).

Explain `uses` and `events` plainly in rule-format.md (they work like imports and declarations). Shared rules declare
them once; table rows should not repeat them.

### 2.2 No hand-written costs, limits or flags

Records the actions rewrite did not touch still check and spend costs by hand (#11, #14, #16, #22, #23, #3).

- Every cost goes through an action's `cost` (`slots` and `pay`), every once-per limit through `limit`.
- Checker: refuse an effect that spends an economy slot or a resource directly, and refuse a spell, talent, feature or
  item with a cost but no action.
- Checker: refuse a value saved as a Property that no rule reads (#28 `resisted`, #8's unread answer, #27 `held` if
  unread). Extend the existing temporary-value check to this.
- **Emberreach's action economy:** document it in rule-format.md or the results document with its source locator
  (slots, refresh, reactions, what spells and talents cost), so I can check it against the rules. #22 raised that it
  isn't clear.
- **Using items costs an action.** Each game's rule for using an item (for example drinking a potion in the SRD) is an
  action cost; apply it to item actions (#3, #30). If a game doesn't say, record a cost gap.

### 2.3 Game conditions vs. temporary effects; conditions carry their own values

- A **game condition** is named in the rules (Prone, Poisoned, Down). Extract these into a conditions table.
- A **temporary effect** (or status) is an unnamed timed bundle a talent or spell creates (Battle Trance in #11, Bless).
  Same mechanics, but it isn't a game rule of its own. Make the distinction in the format.
- **A condition carries its own values**: who caused it, its DC, its chosen options, its counters, passed in with
  `with`. Never write them onto the affected creature as Properties (#17's weakAbility, contagionDc, passes, fails).
- A condition applied by another condition or spell ends with it unless the rules say otherwise (#17: Poisoned must
  end with the contagion).

### 2.4 Changing a roll that already happened

Boon of Fate (#14) and Bardic Inspiration (#16) change a d20 Test after its result is known. Applying a condition to
imitate this is wrong, because it changes the next roll instead. Keep these as the `interrupt` gap until VTTER-131
settles ordering; write everything else about them.

### 2.5 Dice pools

#19: in Blades, "+1d" adds one die to the pool; it is not a value added to a total. Make sure `extra-dice` on a
`dice-pool` check adds to the pool (count) and is read by the pool's keep rule, and that on an `add-and-beat` check it
adds the rolled value. Document both. Fix every Blades record that uses +1d or -1d. Also recheck #19's rating: if the
Stealth plan is how the players declare a clandestine infiltration, no judgment remains and it may be `full`.

## 3. Define once, refer by name

The common thread: games define things once in their core rules, and individual rules refer to them. The importer
should extract these shared definitions as their own labeled records (source, locator, coverage) and records should
refer to them by name. When a game has none of a kind, say so.

### 3.1 Derived stats

Records use names like spellDc, spellMod, conSave, target.ac that nothing defines.

- Extract each game's derived-stat formulas and tables: for the D&D SRD at least ability modifier, proficiency bonus
  by character level (game-wide, not per class), spell attack bonus, spell save DC, saving throw and skill bonuses,
  AC, initiative, passive Perception, hit points. Emberreach, Blades and Dungeon World equivalents (Dodge, max Grit,
  spell test, action dice, stat modifiers).
- Use consistent names (`actor.spellAttack`, `actor.spellDc`, `<ability>Save`) and fix records that use others.
- Checker: once a game's formulas exist, every name a record reads must resolve to a formula, table, declared
  Property or local value. Report unresolved names per game. This starts VTTER-132; note it there.

### 3.2 Attack types and shared checks

- Extract each game's attack types and shared checks as named DiceChecks in labels/rolltypes/: melee and ranged
  weapon attack, melee and ranged spell attack, unarmed strike, **area attack**, saving throws, ability checks.
  Emberreach's attack and spell tests; Dungeon World's attack moves (Hack and Slash, Volley); Blades: none.
- Each check has `traits` (attack, melee, ranged, spell, weapon, area, save) and a **`resolution`**: `attack-roll`
  (d20 vs AC) or `save` (each target rolls vs a DC). Rules that care about attack rolls versus saves can then tell
  them apart.
- Rules that apply to a whole type (ranged attacks with an enemy adjacent or at long range, critical hits, cover)
  become modifiers filtered by trait, written once. Keep their real gaps.
- Records refer to checks by name: Ice Knife (#2) uses `ranged-spell-attack` then `dex-save`; Repulsion Breath (#7)
  is an area attack using `str-save`; Contagion (#17) uses `con-save`. Rewrite every hand-built attack or save.
- Checker: a `check` must resolve to a DiceCheck of that game; a trait filter must name a trait some check has; a d20
  check with no bonus is a warning.

Illustrative only (`traits` and `resolution` are proposed additions):

```json
"ranged-spell-attack": {
  "type": "add-and-beat", "dice": "1d20",
  "add": "actor.spellAttack", "against": "target.ac",
  "traits": ["attack", "ranged", "spell"], "resolution": "attack-roll"
}
```

### 3.3 Areas of effect

- An **areas** table with one row per shape the game defines (cone, cube, cylinder, emanation, line, sphere): its
  parameters, where its origin is, whether the origin is included. Round 1's Emanation and round 2's Cylinder (#13)
  become rows (`partial`, `spatial`).
- An action or attack refers to a shape and supplies its values: `{ "shape": "cone", "length": 30, "from": "self" }`.
  Checker: the shape exists and exactly its parameters are supplied.
- Applying an effect to everyone in an area keeps the `repeat` gap; working out who is inside stays `spatial`. These
  rows are what the cartography builder will read later.

### 3.4 Weapons

#20: weapon damage adds the attribute that goes with the weapon, not a fixed attribute. Weapons get a table with
their damage die and associated attribute (and properties such as light, reach, thrown), and attack and damage rules
read `weapon.attribute` and `weapon.damageDie`. Once the die size comes from a table, re-rate the records that were
`roll-change` only because a die size was a Property.

### 3.5 Classes, subclasses and level progression

#4, #6 and #26 repeat one handler per class. Replace it with data and one shared rule.

- Tables: `classes` (hit die, primary ability, save proficiencies), `subclasses` (with its `class`), and
  `progression` (one row per class or subclass per class level: features gained, choices such as subclass or ability
  score improvement, and class columns such as Bardic die, cantrips, prepared spells and spell slots).
- One level-up rule per game reads the progression rows for the class at its new **class level** (not total level),
  grants listed features and asks for listed choices from the matching table (subclasses filtered by `class`).
- Add a way to **grant a feature** (its actions, modifiers and handlers) to a character, closing the `grant` gap for
  these cases. Update rule-format.md.
- Bardic Inspiration (#16) is a feature granted at Bard level 1: a resource of max(1, Cha mod) uses regained on a Long
  Rest; an action costing a Bonus Action and 1 use on another creature within 60 feet that can see or hear you; the
  creature gains one inspiration die (one at a time, 1 hour) whose size comes from the Bardic die column.
- Other games' advancement in the same shape: Emberreach callings and talents, Dungeon World level-up moves, Blades
  advancement.

### 3.6 Feats and shared benefits

- Feats are table rows with category and **prerequisite**; the generator and level-up rule offer a feat only when its
  prerequisite is met (#14).
- Benefits many features share become shared rules referred to by name: ability score increase (+N to a chosen
  ability, maximum M), proficiency grants, and similar. No more six near-identical steps.

### 3.7 Talents

Talents (#11, #23 and the other callings) become rows in a talents table (talent, calling, cost, kind), each written
by its kind:

- **Passive:** modifiers granted by the talent while it applies (Twin Fang, Dancer using the `provokes` trait,
  Executioner).
- **Triggered:** a handler on an event, no cost (Riposte).
- **Active:** an action paid with the game's resources (Blooded, Battle Trance, Overchannel). Reactions such as Ember
  Shield are off-turn actions with a trigger and the `interrupt` gap.

### 3.8 Moves by class (Dungeon World)

#29: moves belong to a class's move table. Multiclass Master lets you take a move from **another class's** table,
treating your level as one lower. Model moves as rows with `class` and `level`, so the choice can be filtered (class
not your own, level at most yours minus one). If the format can't filter a choice yet, keep the `choice` gap but
store the filter.

### 3.9 Hazards

Falling (#15), dehydration and the other glossary hazards become rows in a hazards table (trigger, damage per unit,
maximum, damage type, resulting condition, mitigation), read by one shared hazard rule. Falling into liquid is a
reaction (cost Reaction, DC 15 Strength (Athletics) or Dexterity (Acrobatics), success halves the damage), with the
`interrupt` gap until VTTER-131.

### 3.10 Clocks (Blades)

Clocks are game-level rows (name, kind, segments, ticks), shared by #5, #9, #10 and others. Rules add ticks to a
chosen clock row, never to a creature or a single `factionClock` Property. The GM's pick is a choice from rows
(`choice` gap if not expressible). Check whether complication severities are defined together; if so, model severity
→ ticks as one table.

### 3.11 Items

Items are rows with type, rarity, attunement, and their **uses** (uses belong to the item, not the character, #3).
Using an item is an action with the game's item-use cost that pays a use and triggers a reusable effect.

## 4. Extraction

- The two page-layout inserts (#16 and #26) both landed in this sample, and both lose real rules: the Bard features
  table (progression data) and the Wizard spellbook copying rules (time and gold per spell level). Fix this in the
  text conversion step, not by hand, and recover the lost rules as their own records.
- Add a check that warns when a section contains a run of table-like numbers or a page number and footer in the
  middle of a sentence.
- Note these cases in the PR description for the extraction-stage ticket I'm writing.

## 5. Per-record fixes

- #2 Ice Knife: `ranged-spell-attack` for the shard, `dex-save` vs the caster's DC for the explosion; split damage
  types into separate values.
- #3 Mender kit: weapon options become a kits column; bandages are an item with 3 uses; using one is an action
  (game's item-use cost, or a cost gap) that pays a use and triggers a reusable heal-grit effect on its target.
- #4, #6, #26: progression data and the shared level-up rule (3.5). Rating partial with `grant` until features can be
  granted. #26 also needs the spellbook rules recovered (4).
- #5: add 3 ticks to a chosen clock row (3.10); the listed outcomes stay unwritten examples.
- #7 Repulsion Breath: an area attack (3.2, 3.3): cone 30 from the dragon, `str-save` vs DC 23, failure pushes up to
  60 feet and applies Prone; add the `repeat` gap; check the stat block for recharge and a shared breath action.
- #8: manual; the options aren't in the source and nothing reads the answer.
- #9: faction clocks are rows; the GM picks which advance (`choice` gap).
- #11, #23: talents table by kind (3.7). Fix Blooded spending Ember with no effect; Battle Trance modifies
  `slot:action`; Ember Shield is a reaction with an attack trigger and the `interrupt` gap.
- #13: areas table row (3.3), partial with `spatial`.
- #14 Boon of Fate: feat row with prerequisite; shared ability score increase; Improve Fate as an off-turn action with
  a trigger, a limit (once per Initiative or Short or Long Rest) and the `interrupt` gap (2.4); remove the fate
  conditions and the fateUsed flag.
- #15 Falling: hazards row (3.9).
- #16 Bardic Inspiration: as in 3.5 and 4.
- #17 Contagion: Poisoned ends with the contagion; the condition carries its own values (2.3); `con-save` vs the
  caster's DC.
- #19 Second Story: dice-pool semantics (2.5); recheck the rating.
- #20: damage adds `weapon.attribute` (3.4).
- #22 Mend Wounds: an action paying 1 Ember with Emberreach's action cost (2.2); the target must be an ally in reach,
  stored even though checking it is `spatial`.
- #24: coin goes to the crew, not each side member. Audit every `target: side` in all 250 for the same mistake.
  *Settled 2026-12-03:* a crew is a [Group](README.md#groups), so coin and heat use `target: "group:crew"`, not `game`.
- #25: only the teammate who follows through gets the setup benefit.
- #27: confirm whether `crucible` reads `held`; if not, partial with `rule-change`.
- #28: remove the unread `resisted`.
- #29: choose from another class's move table, level at most yours minus one (3.8).
- #30: add the item-use action cost for drinking a potion (2.2, 3.11).

## 6. Done when

- Round 2 results are recorded by type, by game, and as labeling errors vs format changes.
- rule-format.md documents every format change above (actions vs effects vs setup choices, game conditions vs
  temporary effects, conditions carrying values, dice-pool semantics, check traits and resolution, areas, grant,
  shared rules), with plain explanations of `uses` and `events`.
- The shared tables and checks in section 3 are extracted for each game, or the game says it has none.
- The checker enforces every rule listed above, and all 250 records pass it.
- The changelog lists each record whose rating or rule changed, and why.
- Tests, typecheck, validate, verify and coverage pass.
- Then a round 3 spot-check: 30 records not in rounds 1 or 2, same format, reported against rounds 1 and 2.
