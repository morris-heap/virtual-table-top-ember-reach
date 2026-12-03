# How much can the format write? (VTTER-103)

250 rules from four games, each rated by the [rubric](rule-format.md#rating). Back to the [object model](README.md).

**The ratings were made by an AI model (Claude).** A person checked two random sets of 30. They disagreed with **16
(53%)** in round 1 and **24 (80%)** in round 2. In round 2, 20 records (67%) were labeling errors, which the format
could already express, and 18 (60%) are written differently under the design that round 2 led to. Read the shares as
estimates. [After the spot-check](#after-the-spot-check) and [after round 2](#after-spot-check-round-2) list what
changed.

## Short answer

- The first draft wrote **20%** of the rules in full. With modifiers, conditions, values handed to effects, picks from a
  table and local values, it writes **35%**.
- **35% (87 rules) need a person under any format**: their result is judgment or story. So `full` can't pass about 65%.
- At least part of **92%** of the rules can be written. That includes records that hold little more than a cost or a
  row of stats.
- No game is near done. Emberreach leads at 54% `full`, and it is the game the draft was designed around.
- These shares are for **single rules**. They don't show that a sheet, a map or a spell list would work. The
  [coverage test](coverage-test.md) writes those areas whole for Emberreach: sheet numbers mostly work, and only 3 of
  16 spells are `full`.

## The set

| Source | Roll style | Rules | License |
|---|---|---|---|
| Emberreach (this repository) | d20 plus modifiers | 80 | Our own work |
| D&D System Reference Document 5.2.1 | d20 plus modifiers | 60 | CC-BY-4.0 |
| Dungeon World, from Dungeon World Data 0.0.8 | 2d6 result bands | 60 | CC-BY-3.0, with some CC-BY-4.0 material. Repository MIT |
| Blades in the Dark System Reference Document | d6 pool | 50 | CC-BY-3.0 |

Each record carries its source's license and attribution. The credit texts are in
[`data-sources.json`](../../tools/importer/data-sources.json).

Rules were picked from each category in an order set by a fixed seed. 25 picks that weren't rules (examples, advice,
introductions) were skipped, each with its reason in `tools/importer/labels/skips.json`, and replaced.

## Results

`full` / `partial` / `manual`, in that order.

| Game | Round 1: the draft | Round 2: changed | Settled (VTTER-131) |
|---|---|---|---|
| Emberreach | 40% / 50% / 10% | 54% / 44% / 3% | 55% / 43% / 3% |
| Dungeon World | 12% / 47% / 42% | 35% / 52% / 13% | 37% / 50% / 13% |
| D&D SRD | 5% / 78% / 17% | 23% / 75% / 2% | 27% / 72% / 2% |
| Blades in the Dark | 16% / 52% / 32% | 20% / 62% / 18% | 20% / 62% / 18% |
| **All** | **20% / 56% / 24%** | **35% / 57% / 8%** | **37% / 55% / 8%** |

Counts for all: round 1 is 50 / 141 / 59, round 2 is 88 / 142 / 20 (51 / 137 / 62 and 89 / 138 / 23 before
the [round 2 fixes](#after-spot-check-round-2)), and [settled](#after-the-format-was-settled-vtter-131) is 92 / 138 / 20. `npm run rules -- report` prints every
category.

Weak spots in round 2: D&D spells (0 of 18 `full`), Dungeon World monsters (0 of 12), and Blades abilities and core
procedures (2 of 14 and 3 of 22).

## Main gaps

Rules naming each gap. A rule may name several. "Alone" counts rules where it is the only one left.

| Gap | Round 1 | Round 2 | Alone in round 2 | Where it bites |
|---|---|---|---|---|
| `judgment` | 54 | 55 | 23 | Blades, Dungeon World |
| `spatial` | 51 | 51 | 14 | D&D spells (range, areas, sight), Emberreach zones |
| `narrative-outcome` | 46 | 47 | 18 | All games |
| `rule-change` | 27 | 26 | 10 | Exceptions to other rules |
| `choice` | 23 | 17 | 9 | Filtered lists: prerequisites, class, level |
| `grant` | 27 | 17 | 1 | Monster tags |
| `interrupt` | 18 | 16 | 5 | Reactions, resisting, changing a roll already made |
| `roll-change` | 62 | 10 | 2 | Dice whose size is a Property, naturals, rerolls, others' rolls |
| `duration` | 22 | 10 | 0 | Concentration |
| `parameter` | 23 | 9 | 1 | A type on added dice |
| `entity` | 9 | 9 | 0 | Summons, familiars, created objects |
| `cost` | 2 | 3 | 0 | Use limits nothing enforces |
| `modifier` | 18 | 2 | 0 | Resistance, which halves |

Round 2 now rates every record tagged `roll-change` or `modifier` again, not only the ones that could become `full`.
That is why `roll-change` fell from 42 to 10 and `manual` from 40 to 23.

## What would help next

If each were solved, with the rules it appears in as the most it could free:

1. **Targeting and areas** (`spatial`, 51). ADR 0014 keeps sight and pathfinding in code, so the format would only name
   a range, a shape and who is picked, and the app would find them. Nearly every D&D spell needs it.
2. **Typed damage and variable dice** (`parameter`, `roll-change`). Dice whose size is a Property, a type on added dice,
   and naturals and margins on a DiceCheck.
3. **Events with a before** (`interrupt`) and **changes to rules** (`rule-change`). Settled on
   [2026-12-03](../decisions/2026-12-03-gameset-effect-rules.md): `rolled:<check>` writes a change to a roll already
   made. Preventing or replacing other events, and `rule-change`, stay open.
4. **Filters on `ask` and `count`** (`choice`, `repeat`).

None of these touches the 87 rules that need a person. A good manual result, where the app shows the rule's text and
records what the table decided, matters as much as more constructs.

## Found while labeling

- **The draft doesn't say how a Player starts an effect**, what it costs, or who may use it. Every spell, move and talent
  assumed it. Actions and action economies now say so; see [below](#actions-and-action-economies).
- **A second damage step is a second hit.** "+1d4 damage" must join the first roll, or Emberreach could give two Wounds.
- **An effect can't be handed anything but an amount** in the draft, so damage lost its type.
- **Properties are trusted.** A rule may read `target.hasActed` or `outnumbered` with nothing to set it. A whole GameSet
  check (VTTER-132) must refuse that, and the `full` share will probably fall when it does.
- **Table rows aren't type-checked**, and a cell can't hold a list, such as a monster's tags.
- **Four roll styles fit only partly.** Dungeon World's 2d6 bands fit. The d20 games need naturals and rolling twice, and
  Blades needs its zero-dice case and its critical. Roll-under and custom dice were tested only with invented examples.

## Limits

- **`full` is not proven.** The checker reads rules as data: it checks actions, names, formulas and cycles. Nothing ran
  them, since the engine is out of scope. A rule can pass and still be wrong.
- **One rater, and the same one designed the round 2 constructs** with these rules in front of it. Round 2 is fitted to
  the set it is measured on. A new sample would score lower.
- **The rubric grew while labeling.** The extra-damage point was added after 140 labels, and those affected were rated
  again.
- **`partial` is wide.** It covers rules with one cost written and rules missing one detail.
- **A small and uneven sample.** About 50 to 80 rules a game, with category sizes chosen by hand. A share for one game
  could easily be 10 points off, and one category much more.
- **Source text.** The D&D text was taken from a PDF. Glossary entries are now split at every entry title; before the
  spot-check, 8 of the 10 ran into the entries after them. A few spells and class features still hold a page footer or
  a sidebar, and `npm run rules -- sample` warns about them; each is rated for its title. The Blades text was taken from
  the publisher's web pages.
- **Fate and OpenQuest weren't sampled.**

## After the spot-check

A person checked 30 records at random against this page and the rubric (2026-12-02). Changes that came from it:

- **Stats rows.** Every sampled spell, magic item and monster now has a row of its stats in our own columns, as the
  rubric's "data is a rule" asked: a spell's level, school, classes, casting time, range, components, duration,
  concentration and damage type; an item's type, rarity and attunement; a monster's tags as one column each.
- **Glossary entries split** at every title (see Limits). The same 10 entries are sampled.
- **Local values.** A step can keep a value with `as` instead of saving it on an Entity. The checker now refuses a
  temporary value saved as a Property, a condition nothing defines, and a loop whose handler has no `when`. It found 37
  records to fix: 20 saved a temporary value, 16 named a condition such as `prone` without listing it in `uses`, and 1
  gave an answer the name of the Property it filled.
- **The rubric's `roll-change` wording** now sends a bonus or penalty to a roll to a modifier, and every record tagged
  `roll-change` or `modifier` was rated again.
- **Bugs in single records**, such as a spell whose caster rolled the target's save, and a use limit that limited nothing.

50 ratings changed, and 40 more records changed only their rule. Round 1 moved too, where the old rating was simply
wrong: Rekindle and Fiends from `full` to `partial`, a reroll move from `partial` to `manual`, and the Tarrasque from
`manual` to `partial` once its tags became a row.

Two points in the review were not taken as written:

- **Rekindle's bands were right.** Missing DC 14 by 1 to 3 is success at a cost in Emberreach (core rules §2.1), so the
  spell still works, with Strain. The record now says so, and adds the Ember, the Strain and the check that the target is
  Down.
- **A loop through a handler is still allowed.** ADR 0014 lets an event lead back to its own effect when the handler's
  `when` stops it. The checker now lists every loop, finds ones through conditions, and refuses one with no `when`.
  Wings of Flying was rewritten so ending the wings early doesn't run the fall twice.

The full list is in [`labels/changelog.md`](../../tools/importer/labels/changelog.md).

### Actions and action economies

The format gained [actions and action economies](rule-format.md#action-economies-and-actions): what a creature chooses
to do, what it pays from the game's slots and resources, when, how often, and who has it.

- **Each sampled game declares its economy, or says it has none:** Emberreach and the D&D SRD have one. Dungeon World
  and Blades don't, and say why.
- **Basic actions are catalogued** from the sources: Emberreach's 13, the D&D SRD's 15, and Dungeon World's 8 basic and
  13 special moves. Blades' 12 rated actions are a table. Emberreach's file also has an action for each spell and each
  talent you use, with the Ember costs in `/data`.
- **Hand-written costs became `cost` and `limit`** in 7 records and the 18 sampled spells. A spell's casting time is now
  its cost, and its slot a row paid. Only one rating moved: Dungeon World's Human went from `manual` to `partial`, as its
  once-a-battle limit is now real.
- **The economies were tested with invented games** shaped like three-action and standard/move/swift economies. The
  approved sources have neither.
- `npm run rules -- actions emberreach calling=Hexer` builds a level 1 character from the callings, backgrounds, talent
  and spell tables and lists what it can do, on and off its turn, with costs.

## After spot-check round 2

A person checked 30 more records, none from round 1 (2026-12-02).

| Round | Disagreed | Wrong rating | Wrong rule | Blades | D&D | Dungeon World | Emberreach |
|---|---|---|---|---|---|---|---|
| 1 | 16 of 30 (53%) | 5 | 11 | 5 of 8 | 4 of 6 | 4 of 8 | 3 of 8 |
| 2 | 24 of 30 (80%) | 6 | 18 | 7 of 8 | 10 of 11 | 1 of 4 | 6 of 7 |

The rate mixes two things, so round 2 splits each disagreement by cause. A **labeling error** is a rule the format could
already express that the record got wrong. A **format change** is a record that was right for the format of its day,
written differently under the design round 2 led to. A record can be both. Round 1 was not split.

| | Records | Blades | D&D | Dungeon World | Emberreach |
|---|---|---|---|---|---|
| Labeling error | 20 (67%) | 6 | 9 | 0 | 5 |
| Format change | 18 (60%) | 3 | 9 | 1 | 5 |
| Both | 14 | 2 | 8 | 0 | 4 |

The labeling-error share measures the labels; the format-change count measures how far the design moved. The most
common causes:

1. **Costs and limits written by hand** instead of through an action's `cost` and `limit`, at times on top of an
   action in the GameSet file that already charged them.
2. **Shared definitions missing**, so each rule rebuilt or skipped them: class progression, clocks, areas of effect,
   hazards, talents, moves by class.
3. **Hand-built rolls** with a missing or undefined bonus.
4. **The wrong target**: `side` for the crew or for one teammate.
5. **Values saved that nothing reads**, or options the source doesn't give.

Fixed now, in the 30 and wherever the same mistake was in the 250: the labeling-only errors, every `target: side`
(three were wrong, and one gave you a bonus twice), and flags that nothing read. Game stats that only an unsampled rule
reads, such as stress or exhaustion, were left; once names resolve, the checker will warn about them (VTTER-132). The four area-of-effect definitions became rows of an
`areas-of-effect` table. 7 ratings changed and 9 more records changed only their rule; round 1 moved where its rating
was just as wrong. The list is in [`labels/changelog.md`](../../tools/importer/labels/changelog.md).

Left for the [design changes](design-round2.md): records that are both, or only a format change, are rewritten when the format gains
what they need. Format concepts are VTTER-131, shared definitions and name resolution are VTTER-132, and class
progression and the text conversion fixes have tickets of their own.

## After the format was settled (VTTER-131)

The [2026-12-03 decision](../decisions/2026-12-03-gameset-effect-rules.md) settled the format, and the checker now
enforces it. Every record that broke a new rule was rewritten, and so was every record a new construct can now write.
The list, with the reason for each, is in [`labels/changelog.md`](../../tools/importer/labels/changelog.md). These are
format changes, not labeling errors: no person has checked them yet.

- **Costs and limits by hand: none left.** Records that spent a slot, Ember, Momentum, Dread, a use or coin in a step, or
  kept a once-per flag, are now each an action with a `cost` and a `limit`. The actions they grant moved out of the
  Emberreach GameSet file into the records (21 of them); the file keeps the economy and the basic actions, plus the
  talents and spells nothing sampled. Two more records refreshed a slot by hand.
- **Changing a roll that already happened** is an action or handler on `rolled:<check>`, so Dark One's Own Luck, Boon of
  Fate, Bardic Inspiration and landing in liquid lost `interrupt`. Preventing or replacing anything else keeps it.
- **A filtered `ask`** wrote Crucible's mineral, Divine Intervention's spell and Dungeon World's level-up move.
- **A condition's own values:** Contagion and Halfling Pipeleaf carry theirs, and Poisoned ends with the contagion.
- **Item use** costs what each game says: a Bonus Action for a D&D potion, a Fast action for an Emberreach bandage or
  Deep mineral.
- **Blades dice pools:** every +1d adds a die to a pool. `fortune`, `engagement` and `healing` became DiceChecks, and
  every pool rolls 2d6 keeping the lowest at zero dice.

| | Round 2 | Settled |
|---|---|---|
| `full` / `partial` / `manual` | 88 / 142 / 20 | 92 / 138 / 20 |
| `interrupt` | 16 | 11 |
| `choice` | 17 | 13 |
| `rule-change` | 26 | 24 |
| `roll-change` | 10 | 9 |
| `modifier` | 2 | 0 |
| `cost` | 3 | 2 |

13 ratings changed, all up, and 42 records changed only their rule.

**Still warnings, not errors.** Across the four games, 41 effects have nothing that starts them and 45 Properties are
written that no rule reads. Most are rules the sample doesn't include (a move's trigger, a stat that only an unsampled
rule uses). They become errors when names resolve (VTTER-132). So do rolls named after a shared check that no game
defines yet, such as `roll:weapon-damage` or `roll:attack`.

## After shared definitions (VTTER-132)

Each game now defines once what its rules read, in `tools/importer/labels/shared/`
([decision](../decisions/2026-12-03-shared-definitions.md), [format](rule-format.md#shared-definitions)), and the
warnings above are errors. Every record was rewritten to read the shared names, to start each effect, and to reach
clocks and item uses as live instances; 103 records changed, listed with why in
[`labels/changelog.md`](../../tools/importer/labels/changelog.md). These are format changes, not labeling errors: no
person has checked them yet.

- **Names: 143 unresolved → 0.** Derived stats are formula Properties of each game's creature table (`actor.spellDc`,
  `<ability>Save`, Emberreach's `dodge`), and a Test's own fields (`test.kind`, `test.skill`) became Properties of the
  creature or local values the rule binds.
- **Dead ends: 88 → 0.** Before this change `npm run rules -- validate` printed 92 warnings: 4 per-game lines
  counting the 143 unresolved names above, 41 effects nothing started, and 47 Properties written that nothing read.
  The 47 are one warning per writing record, 39 distinct Properties: `subclass` and `preparedSpells` were each
  written by three records, and `feats`, `stress`, `phase` and `healingClock` by two. (The section above says 45; it
  was counted before the last relabel of VTTER-131. The VTTER-132 plan said 91, a miscount of the same 92.) Most
  effects gained the action or handler the source names. Some Properties gained a real reader (Emberreach's
  attributes are read by the Test, its level-5 bonuses by the attack and spell Tests); some were story and stopped
  being stored.
- **Named checks:** D&D's generic `d20-test` became twelve checks with traits, so Bane hits `trait:attack` and
  `trait:save`; Dungeon World's Hack and Slash and Volley, and Emberreach's attack, spell and dodge Tests, are named
  checks. Blades has none.
- **Areas, weapons, hazards and items** are shared tables. A roll can name a dice Property, so Emberreach's weapon damage
  lost its `roll-change` gap. Clocks and item uses are live instances, so making a mission or project clock (Blades) is
  the `entity` gap.

| | Settled | Shared |
|---|---|---|
| `full` / `partial` / `manual` | 92 / 138 / 20 | 94 / 134 / 22 |
| `roll-change` | 9 | 7 |
| `choice` | 13 | 14 |

8 ratings changed: two Emberreach damage rules up to `full`, two Blades clock rules down to `manual`, and four gained a
gap they had hidden (a choice of several clocks, repeating a breath for each creature, the GM's DC, a reputation that is
only story).

**Escapes.** 16 Properties are read only by a rule outside the sample (`readBy`), all in third-party games: D&D's
subclass, feats and prepared spells, Dungeon World's known moves and spellbook, Blades' stress and rep, and others.
23 actions were added so an effect has something to start it, each an action the source rule names (a monster's
Multiattack, a Dungeon World move's trigger, Blades' push and resist). `npm run rules -- report` lists every one.
VTTER-147 (classes, feats, talents and moves) should replace most `readBy` entries with real readers.

## After spot-check round 3 (VTTER-150)

The user checked 30 more records that neither round 1 nor round 2 had checked, against the format as it stands
after VTTER-132 ([rating](rule-format.md#rating)). 12 were Emberreach records labeled against core rules v0.4; the
sheet showed the same section and paragraph from v0.6, flagged, and each was still the same rule. Six records in
shapes VTTER-132 replaced were rewritten first, but only off the sheet: the sampled ones were judged as delivered.

| Round | Disagreed | Wrong rating | Wrong rule | Labeling error | Format change |
|---|---|---|---|---|---|
| 1 | 16 of 30 (53%) | 5 | 11 | not split | not split |
| 2 | 24 of 30 (80%) | 6 | 18 | 20 (67%) | 18 (60%), 14 both |
| 3 | 14 of 30 (47%) | 1 | 13 | 9 (30%) | 5 (17%), none both |

Round 3: **16 agreed, 14 disagreed**. By game:

| Game | Checked | Agreed | Disagreed | Wrong rating / wrong rule | Labeling / format |
|---|---|---|---|---|---|
| Blades in the Dark | 3 | 1 | 2 | 0 / 2 | 1 / 1 |
| D&D SRD 5.2.1 | 11 | 3 | 8 | 1 / 7 | 5 / 3 |
| Dungeon World | 4 | 3 | 1 | 0 / 1 | 1 / 0 |
| Emberreach | 12 | 9 | 3 | 0 / 3 | 2 / 1 |
| **All** | **30** | **16** | **14** | **1 / 13** | **9 / 5** |

- **The labeling-error rate fell from 67% to 30%.** Three of the nine came from the VTTER-132 relabel: the pipeleaf's
  uses never reach its item instance (`0b1485ce`) and heavy armor adds its Dodge again on top of `armorDodge` and never
  ends (`24c0d7ad`), both reported before the sheet was marked, and Frost Brand reads `item.attuned` from any drawn
  item, with no rule that attunes (`02804d53`), found only by the review. The rest are a missing table row (`105540ee`: Arcana and
  History), a wrong rating (`0e616cd1`: no subclass check, and total level for Warlock level), a stale note
  (`06191d0e`), casting that doesn't make its first attack (`08b7d9a4`), and two minor ones: Strain on the base Ember
  rather than the Ember spent (`1ab899b6`), and options that can't give +1d and -1d together (`064e69ef`).
- **The five format changes** are four records left in pre-VTTER-132 shapes so they could be judged as delivered
  (`36706f28`, `04e2f0dd`, `04134d10`, `1d6ebf4e`), and one `roll-change` the format now writes with `.natural`
  (`6ae1e848`).
- **Agreed but noted:** Simulacrum (`03d80ff1`) keeps an honest `entity` gap; making a copy with a snapshot of stats
  needs an entity-creation step (VTTER-151).

**Fixed after marking:** all 14, listed in [`labels/changelog.md`](../../tools/importer/labels/changelog.md). D&D gained
a basic Attune action, so an item's attunement has a rule that sets it. Strain is rated `partial` (`parameter`) until an
action's effect can read what it paid (VTTER-152). Rules that need class levels and progression (the Fiend spells, the
Bardic die) are rated `grant` until VTTER-147. One `readBy` (`subclass`) now has a sampled reader, so 15 remain.

## Using the labels for a model

The labels are model output. Before training anything on them, check the terms on training with an AI model's output,
and each source's note (`aiTraining` in the manifest: only Emberreach is cleared as our own work).
