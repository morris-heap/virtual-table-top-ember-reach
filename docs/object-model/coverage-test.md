# Can the format run a character sheet, terrain and spells? (VTTER-103)

The [sample](rule-format-results.md) rates single rules. This test writes **whole areas** of Emberreach (core rules
v0.4) in the [format](rule-format.md): every number on the [character sheet](../../sheets/character-sheet.md), every map
property, material rule and trap, and every spell. Back to the [object model](README.md).

**Nothing here was run.** The rules engine doesn't exist, so these are tables that pass a checker. The ratings are an AI
model's (Claude), and no person has checked them.

## Short answer

| Question | Answer |
|---|---|
| Character sheet | **The numbers, yes. Building a character, only partly.** Every computed number has a formula except attack damage. 10 of 14 creation and sheet rules are `partial` |
| Terrain effects | **The values, yes. What they do, mostly no.** Materials, the movement cost and the five traps are written. Movement, sight and stacking between layers are not |
| Spells | **No.** 3 of 16 spells are `full`, 11 are `partial` and 2 are `manual` |

So the format holds the data a sheet, a map and a spell list need. It doesn't yet say enough to run them.

## Counts

| Area | Rules | `full` | `partial` | `manual` | Needs a rule | No mechanic |
|---|---|---|---|---|---|---|
| Character | 14 | 3 | 10 | 1 | 0 | 0 |
| Spells and what they need | 30 | 10 | 16 | 4 | 0 | 0 |
| Terrain | 41 | 14 | 8 | 13 | 3 | 3 |

*Spells and what they need* counts the 16 spells, the spell table, casting, damage, rolls, Ember recovery and Backlash.
**Needs a rule** means the game doesn't have the rule yet. **No mechanic** means a value that is only shown.

The tables are in [`tools/importer/coverage/emberreach/`](../../tools/importer/coverage/emberreach/).
`npm run rules -- coverage` prints these counts, and `npm test` checks the files.

## Which areas a game has

Each game decides its own areas. `npm run rules -- areas <game>` reads the data files listed in
[`games/<game>.json`](../../tools/importer/games/) and takes every list of things in them as an area. Nothing assumes
that a game has spells, terrain or Callings.

| Game | Areas found | Examples |
|---|---|---|
| Emberreach | 17 | Callings, talents, both spell lists, minerals, map properties, materials |
| Dungeon World | 18 | Moves, classes and their moves, spells by level, equipment, monsters |

For each area it drafts a table from the data, unrated, and counts how many entries the written tables hold. On
Emberreach this found three areas the hand-written test had missed or only partly holds: **Difficulties** (0 of 5),
**Momentum costs** (0 of 7) and the **Supply die** steps (0 of 4). Five describing or unbuilt map properties have no
table either.

**It finds only what is in data.** Weapons, casting, Backlash and the derived numbers are written only in the rules
text, so no area comes from them. A game with no data files, only text, gets no areas. Some choices still need a
person: which files make up the game, which lists to leave out (each with a reason), and the rules themselves.

## What the check proves

- Every file passes the rule checker, and everything one rule `uses` is defined by another.
- The character file declares its Properties. Every name its formulas and sheet lines read exists, no formula reads
  itself, and every quoted table column is there.
- For Emberreach: every field on the sheet template has a line, and every spell, map property, material rule and trap is
  listed.
- Table numbers agree with `/data`.

It doesn't prove that a formula gives the right answer or that a rule does what the book says. In spell and terrain
rules, Property names are still trusted.

## Character sheet

| How a field is filled | Fields |
|---|---|
| Typed or picked, then stored | 19 |
| Computed by a formula | 31 |
| Read from a table | 9 |
| Blocked | 1: attack **Damage** |

**To hit** counts as computed, but only for each pair of Attribute and skill. The format can't build one for each attack
line.

One level 1 character, worked **by hand** from the formulas: a Stoneborn Warden with a shield, assigning Might 3,
Grace 1, Wits 1, Lore −1, Spirit 2 and Presence 0.

| Number | Formula | Result |
|---|---|---|
| Might | min(4, 3 + 1 + 0) | 4 |
| Max Grit | 12 + 4 + 1 × 5 | 21 |
| Max Ember | 2 + Spirit 2 | 4 |
| Dodge | Grace 1 + heavy 3 + shield 1 | 5 |
| Will | Spirit | 2 |
| Wound slots | 3 + 1 | 4 |
| Melee to hit | Might 4 + Melee 2 + 0 | 6 |

Not covered: what each talent, signature feature and Ancestry trait does (they are shown as text), and the lasting
bonuses that change sheet numbers, such as *Iron Oath*.

## Terrain

- **Written:** the Difficult cost and cap, what each material gives, the properties each map type brings, the five traps
  with their dodge roll, and Burning apart from the Action to put it out.
- **Not written:** refusing a move, walls and Portals, sight, shelter and cover between layers, the top ground rule,
  and which value wins when layers disagree.
- **The app already does movement.** `app/src/engine/mapRules.ts` applies Difficult, Impassable, Icy, blocking edges
  and layering in code. [ADR 0014](../adr/0014-gamesets-and-property-tables.md) keeps pathfinding and sight in code, so
  much of this gap is by design. What the format lacks is a stated list of what a table hands to that code.
- Traps and Burning are `full` or nearly so on paper, and the app applies neither yet.

## Spells

| Rating | Spells |
|---|---|
| `full` | Mindspike, Radiant Lash, Smite the Dark |
| `partial` | Ember Bolt, Shatter, Binding Glyph, Blink, Veil, Forge Lance, Mend Wounds, Bless, Ward of Flame, Rekindle, Calm |
| `manual` | Kindle, Purify |

- **Range and area** stop 7 rules. A spell that hits one foe works, and one that hits a zone or a line doesn't.
- **Casting works up to the natural 1**, which nothing can read, so Backlash never starts.
- **Damage ignores its type.** The type is passed along, but Emberkin resistance and half healing for Hollowborn aren't
  applied.

## What this adds for VTTER-131

| The format lacks | Seen in |
|---|---|
| A declaration of each Property, with its type | The character file had to add one outside the format |
| Reading the Property that a value names | A Calling's casting Attribute needs a chain of `if` |
| One computed row for each row of another table | Attack lines |
| Creation limits: filtered picks and "this choice is legal" | Array, free skill ranks, talents, spells, minerals |
| A roll that adds its Boon die itself | Every roll needs an effect run first |
| What a table hands to the app's map code | Movement, sight and layering |

## Questions about the rules

Writing every rule showed places where the [core rules](../../rules/core-rules.md) don't say enough for a program.
**Nothing was changed.** Each needs the author's decision.

| # | Where | Question |
|---|---|---|
| 1 | §4, §9 | Does a caster gain a talent **and** a spell each level (§4), or one **or** the other (§9)? |
| 2 | §7.3, §8.1 | A kit has "3 Supply", but Supply is one die starting at d8. What are the 3? *Answered 2026-12-06 (VTTER-11): a kit gives your Supply die at d8.* |
| 3 | §5.3 | Do Bless, Ward of Flame and Blink need a roll? No DC is listed |
| 4 | §5.3 | Binding Glyph ends when the target passes DC 12. Who rolls, and what is added? Players roll all dice |
| 5 | §5.3, §6.9 | What does Invisible (Veil) do? |
| 6 | §5.3 | Calm ends "rage", which is no condition |
| 7 | §5.3, §6.3 | What is the range of a spell that names none? §6.3 says only "most spells" reach Far |
| 8 | §5.3 | Rekindle removes a Wound. Who picks which, and does half Grit round down? |
| 9 | §5.3 | Does Shatter or Forge Lance roll once, or once for each foe? |
| 10 | §8.2 | "Grit dice: half your max Grit": what is rolled? |

## How far to trust it

- **Ratings move between readings.** Seven spells were also in the sample. Three were rated differently here: Ward of
  Flame and Rekindle went from `full` to `partial` because this reading counted what the rules leave unsaid, and Kindle
  went from `partial` to `manual` because its table row is counted apart. The sample's ratings are unchanged.
- **One author.** The same model wrote the tables, rated them and wrote the checker.
- **Emberreach only.** The format was shaped around it, so other games would do worse.
