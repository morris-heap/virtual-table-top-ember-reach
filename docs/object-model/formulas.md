# Formulas, and other designs (VTTER-103)

How a [rule](rule-format.md) writes a value, and what was compared before choosing. Back to the
[object model](README.md). Settled on [2026-12-03](../decisions/2026-12-03-gameset-effect-rules.md) (VTTER-131):
**our own parser**, with the rules below.

## The language

Values only: a formula reads Properties and never changes one. It has no loops, assignments or user functions.

| Part | Written |
|---|---|
| Values | `3`, `0.5`, `true`, `'fire'` |
| Names | `grit`, `target.armor`, `wound-attribute` |
| Arithmetic | `+ - * /`, a leading `-` |
| Comparisons | `== != < <= > >=`, not chained. `==` and `!=` read an Entity as its id, as in `actor.taunter != self` (VTTER-308) |
| Logic | `and`, `or`, `not` |
| Functions | `min`, `max` (two or more), `floor(x)`, `ceil(x)`, `abs(x)`, `if(test, then, else)`, `lookup(table, row)` or `lookup(table, row, column)`, `count(table)`, `count(table, value)` (the entries of a list of row ids that are the value) or `count(table, column, value)`, `has(condition)`, `lowest(value)` (the least of a value among the Entities in play on this one's Side, each worked out as itself, as in `lowest(chips) >= 3`) |
| Places on the map | `distance(a, b)` in hexes, `arc(a, b)` (`'front'` or `'rear'`: b as seen from a's facing), `sees(a, b)`, `terrain(a, 'cover')` (a map Property in a's hex). Each takes Entities (`self`, `target`, `actor`), and the app's code works them out (VTTER-133) |

Loosest binding first: `or`, `and`, comparisons, `+ -`, `* /`, leading `-` and `not`.

**A hyphen between two name characters is part of the name**, so subtraction needs spaces: `flux - containment`. The
paper tests already write it so. A formula has at most 200 characters and 20 levels of nesting.

- **Division by zero** gives 0, and the log records a warning, so one bad number can't stop a battle.
- **Rounding** is only ever written: `floor` or `ceil`. Nothing rounds by itself. `ceil` is new
  (VTTER-131).
- **A missing Property** is refused by the GameSet check once names resolve (VTTER-132). At runtime, a declared
  Property with no value yet reads as its `default`.
- **A Property named by a value:** an Entity is a table of its Properties, so `lookup(self, castingAttribute)` reads
  the Property whose name is in `castingAttribute`. This replaces a chain of `if` ([coverage test](coverage-test.md)).

## Choosing how to read formulas

The need: no way to run code, a bounded cost, and the functions above.

| Option | License | Fit |
|---|---|---|
| Our own parser (`tools/importer/src/rules/formula.ts`) | Ours | Exactly the language above. About 150 lines, no dependency. Parses only so far |
| [CEL](https://github.com/google/cel-spec) with [`@marcbachmann/cel-js`](https://github.com/marcbachmann/cel-js) 8.0.0 | MIT, no dependencies | A published specification: side-effect free and terminating. Takes custom functions, and limits on expression size |
| CEL with [`@bufbuild/cel`](https://github.com/bufbuild/cel-es) 0.6.2 | Apache-2.0, 2 dependencies | The same language |
| [`cel-js`](https://github.com/ChromeGG/cel-js) 0.8.2 | MIT, 2 dependencies | The first library's README gives a guide for moving away from it |
| `expr-eval` 2.0.2, `jexl` 2.3.0 | MIT | Neither has published a change since 2022 |
| `filtrex` 3.1.0 | MIT | Not examined further |

Versions and licenses are from the npm registry on 2026-11-29. No library was run against our formulas.

How CEL differs from what the draft writes, from its
[language definition](https://github.com/google/cel-spec/blob/master/doc/langdef.md):

- Names can't hold a hyphen, so `wound-attribute` would read as a subtraction.
- Logic is `&&`, `||`, `!`, and `if` is `test ? then : else`.
- `has(e.f)` is a built-in macro that tests whether a field is set. Our `has(condition)` needs another name.
- There is no automatic conversion between whole numbers and decimals, so `budget * 0.5` needs a conversion.
- `min`, `max`, `floor`, `abs`, `lookup` and `count` would be functions we register.

**Chosen: our own parser.** CEL's guarantees are real, but we would rename every table, replace `has`, and still write
most functions ourselves, and these formulas are small. VTTER-131 found no need for typed formulas, string or list
operations, or rules from other programs, which were the reasons to take CEL.

## Foundry's Pathfinder 2e rule elements

Read from the public
[guide to rule elements](https://github.com/foundryvtt/pf2e/wiki/Quickstart-guide-for-rule-elements) on 2026-11-29. The
source is on `hold` in the data manifest, so no code or data was copied or labeled.

A rule element is a JSON entry on an item, with a `key` naming its kind. It acts while the item is on a character.

| Their idea | Ours |
|---|---|
| `FlatModifier` with a `selector` and a `predicate` | A [modifier](rule-format.md#modifiers-and-conditions) with `on` and `when` |
| Bonus types that control stacking | Each Property names how modifiers combine. Not yet in the format |
| `GrantItem` | Applying a condition, or adding a row |
| `ChoiceSet` | `ask` from a table. Ours can't filter the list |
| `DamageDice`, `RollTwice`, `SubstituteRoll` | The `extra-dice` and `keep` modifiers. No substitute roll, and no type on added dice |
| `AdjustDegreeOfSuccess`, `AdjustModifier` | Missing: `rule-change` |
| `Immunity`, `Resistance`, `Weakness` | A modifier on the damage taken. No damage type in the damage effect itself |
| One kind of element for each thing the system does | Eight actions, and tables |

The lesson: their kinds are mostly **lasting statements** about a character, not steps. The first draft only had steps and
events, which is where `modifier`, `grant` and much of `roll-change` came from.
