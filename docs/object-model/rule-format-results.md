# How much can the format write? (VTTER-103)

250 rules from four games, each rated by the [rubric](rule-format.md#rating). Back to the [object model](README.md).

**The ratings were made by an AI model (Claude).** A person checked a random 30 of them and disagreed with **16
(53%)**. In 4 the rating itself was wrong; in the other 12 the rating stood but the rule written for it was wrong or
incomplete. Read the shares as estimates. [After the spot-check](#after-the-spot-check) lists what changed.

## Short answer

- The first draft wrote **20%** of the rules in full. With modifiers, conditions, values handed to effects, picks from a
  table and local values, it writes **36%**.
- **35% (87 rules) need a person under any format**: their result is judgment or story. So `full` can't pass about 65%.
- At least part of **91%** of the rules can be written. That includes records that hold little more than a cost or a
  row of stats.
- No game is near done. Emberreach leads at 55% `full`, and it is the game the draft was designed around.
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

| Game | Round 1: the draft | Round 2: changed |
|---|---|---|
| Emberreach | 41% / 49% / 10% | 55% / 43% / 3% |
| Dungeon World | 12% / 47% / 42% | 35% / 52% / 13% |
| D&D SRD | 5% / 72% / 23% | 23% / 68% / 8% |
| Blades in the Dark | 16% / 54% / 30% | 20% / 64% / 16% |
| **All** | **20% / 55% / 25%** | **36% / 55% / 9%** |

Counts for all: round 1 was 51 / 137 / 62, and round 2 is 89 / 138 / 23. `npm run rules -- report` prints every
category.

Weak spots in round 2: D&D spells (0 of 18 `full`), Dungeon World monsters (0 of 12), and Blades abilities and core
procedures (2 of 14 and 3 of 22).

## Main gaps

Rules naming each gap. A rule may name several. "Alone" counts rules where it is the only one left.

| Gap | Round 1 | Round 2 | Alone in round 2 | Where it bites |
|---|---|---|---|---|
| `judgment` | 54 | 55 | 23 | Blades, Dungeon World |
| `spatial` | 51 | 51 | 14 | D&D spells (range, areas, sight), Emberreach zones |
| `narrative-outcome` | 45 | 46 | 18 | All games |
| `rule-change` | 26 | 25 | 9 | Exceptions to other rules |
| `choice` | 23 | 17 | 9 | Filtered lists: prerequisites, class, level |
| `grant` | 27 | 17 | 1 | Monster tags |
| `interrupt` | 18 | 16 | 5 | Reactions, resisting, changing a roll already made |
| `roll-change` | 62 | 10 | 2 | Dice whose size is a Property, naturals, rerolls, others' rolls |
| `duration` | 22 | 10 | 0 | Concentration |
| `parameter` | 23 | 9 | 1 | A type on added dice |
| `entity` | 9 | 9 | 0 | Summons, familiars, created objects |
| `cost` | 2 | 4 | 0 | Use limits nothing enforces |
| `modifier` | 18 | 2 | 0 | Resistance, which halves |

Round 2 now rates every record tagged `roll-change` or `modifier` again, not only the ones that could become `full`.
That is why `roll-change` fell from 42 to 10 and `manual` from 40 to 23.

## What would help next

If each were solved, with the rules it appears in as the most it could free:

1. **Targeting and areas** (`spatial`, 51). ADR 0014 keeps sight and pathfinding in code, so the format would only name
   a range, a shape and who is picked, and the app would find them. Nearly every D&D spell needs it.
2. **Typed damage and variable dice** (`parameter`, `roll-change`). Dice whose size is a Property, a type on added dice,
   and naturals and margins on a DiceCheck.
3. **Events with a before** (`interrupt`) and **changes to rules** (`rule-change`). These need VTTER-131's ordering,
   pausing and undo.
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

## Using the labels for a model

The labels are model output. Before training anything on them, check the terms on training with an AI model's output,
and each source's note (`aiTraining` in the manifest: only Emberreach is cleared as our own work).
