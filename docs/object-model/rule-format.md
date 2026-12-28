# The rule format (VTTER-103, settled by VTTER-131)

The [effects](effects.md) made precise enough to check by program, and the way rules were rated against it.
Back to the [object model](README.md). The checker is in `tools/importer/src/rules/`. It reads a rule as data and never
runs it. The app's table engine (`app/src/engine/gameset/`) runs a published GameSet, and refuses what it hasn't built. The open points were settled on
[2026-12-03](../decisions/2026-12-03-gameset-effect-rules.md), and the checker enforces them.

## Words

| Word | Means |
|---|---|
| **Action** | What a creature chooses to do, and what it pays. It lives under `actions` in the record of the rule that grants it, and may run an effect |
| **Effect** | A named list of steps. The name `effects` is kept, but an effect need not happen *to* anyone: it is just the steps that run. An action, a handler, a condition or another effect starts it. An effect that nothing starts never runs, so the checker refuses one |
| **Setup choice** | Data for character creation or level-up, chosen once: a kit's weapon, a background, a subclass, a feat's ability increase. It is a table column of options or a handler on creation or level-up, never an action |
| **Game condition** | A condition the rules name, such as Prone, Poisoned or Down. It goes in the game's conditions table |
| **Temporary effect** | An unnamed timed bundle a talent or spell makes, such as Battle Trance or Bless. It is written as a condition in the record that makes it |
| **Feature** | Actions, modifiers and handlers a creature keeps until removed, such as a class feature. See [features](#features) |

**`uses` and `events` are declarations, like imports.** `uses` names the effects, tables, DiceChecks and conditions a
rule needs from another rule of the same game, so the checker knows they exist. `events` names events the game fires
that the app doesn't. A shared rule declares them once, and table rows don't repeat them.

## A rule

A rule is a fragment of a GameSet: any of these keys, and no others.

| Key | Holds |
|---|---|
| `tables` | Name → `{ "rows": { … } }` |
| `formulas` | Name → [formula](formulas.md) |
| `diceChecks` | Name → a [DiceCheck](#dicechecks) |
| `effects` | Name → a list of steps |
| `handlers` | A list of `{ on, when, every, apply }`. `apply` is an effect name or a list of steps |
| `events` | Names of events the GameSet fires, beyond the app's `enter`, `leave`, `start-of-turn`, `touch`, `changed:<name>` and `rolled:<check>`, and the turn order's `end-of-turn`, `start-of-round` and `end-of-round` (VTTER-133) |
| `modifiers` | A list of [modifiers](#modifiers-and-conditions) that hold while the rule's subject has it |
| `conditions` | Name → a [condition](#modifiers-and-conditions) |
| `actionEconomy` | What a creature gets to spend on its turn, once for each GameSet: see [actions](#action-economies-and-actions) |
| `actions` | Name → an [action](#action-economies-and-actions): what a creature chooses to do, and what it pays |
| `features` | Name → a [feature](#features) |
| `uses` | Effects, tables, DiceChecks and conditions that another rule of the same game defines |

The ticket's words map onto it like this:

| Ticket | In the format |
|---|---|
| Source | The record's `sourceId`, `license`, `attribution`, `locator` |
| Subject | The table or object that carries the rule, and `self` inside it |
| Target | A step's `target` |
| Condition | A step's or handler's `when` |
| Effects (operation, stat, value) | A step's `do`, `property`, `value` |
| Duration | `until`, naming the event that ends it, or `end-of-next-turn`, or `for` a length of time |
| Coverage | The record's `coverage` and `gaps` |

## Steps

| `do` | Fields | Notes |
|---|---|---|
| `set` | `property` or `as`, `value` | `value` may be `[]` to empty a table. With `as`, it keeps a [local value](#local-values) instead |
| `add` | `property`, and `value` or `row` | A negative value takes away |
| `roll` | `dice` or `check`, `add`, `as`, `by`, `area`, `into`, `explode`, `times`, `look` | `dice` is `2d6`, `rods d6`, `d{left}` (as many sides as a value holds, VTTER-155), or a `dice` Property such as `weapon.damageDie`. `times` rolls all of the dice that many times over. `by` is `player` or `gm`. `into` keeps every die in a `pool` Property, to spend one at a time ([dice pools](#dice-pools)). While the `explode` formula is true, a die that shows its highest face adds another die, which can do the same, up to the limit of dice in one roll; a kept roll's `.again` counts them. `look` is a formula for the name of how the dice look, such as `if(net > 0, 'plunder', 'peril')`; `labels.dice` in the GameSet's `combat.json` gives each look its name and colours (VTTER-234) |
| `pick` | `from`, and `bands` or `table` | `bands` are `[upTo, effect]` pairs, rising, `upTo` included, the last `null`. A `table` row names an effect |
| `apply` | `effect`, `condition` or `feature`, `until`, `for`, `amount`, `with`, `area` | `amount` and the named values in `with` are handed to the effect or condition, which reads them by name (an effect) or as `condition.<name>`. `for` is `{ count, unit }`, in rounds, minutes, hours or days |
| `remove` | `condition` or `feature`, or `property` and `row` | |
| `move` | `distance` or `within`, `jumps`, `toward`, `away` | `distance` is a number of zones, and `within` a formula giving a range band of the map, as in `"within": "'far'"`. With `jumps: true` nothing in between matters: no wall, no one in the way, no slow ground. `away: self` allows only hexes farther from that Entity. On a live table whoever used the rule picks the hex, or leaves the token where it is; one with no token on the map is moved by hand, so say the move in a `note` too (VTTER-359) |
| `ask` | `who`, `as`, `options` or `from` or `min` and `max`, `offer`, `count`, `filter` | `who` is `player`, `gm` or `target`. `offer` gives some options a formula each and leaves out those that are false; with one left, nobody is asked (VTTER-155). Two or more named options, `count` rows of the table named by `from`, or a whole number from `min` to `max` (VTTER-133). `filter` offers only the rows it is true for, reading each as `row`, as in `row.class != class and row.level <= level - 1`. From a table with live instances, the answer is one instance, read as `<as>.<Property>` ([Live instances](#live-instances)) |
| `note` | `text`, `degree`, `margin`, `against`, `sum` | Shows `text`, at most 500 characters, to whoever runs the table, who applies it by hand. `{formula}` in it shows a value, as in `{dealt} damage` (VTTER-89). It is logged, never pauses and changes nothing ([2026-12-08](../decisions/2026-12-08-note-action.md)). An effect may be `note` steps only, and gain others later. With `degree`, a formula giving one of the ids in `labels.degrees` of `combat.json`, it is the result of the roll before it, shown as a word on that roll's card (VTTER-333), and `text` may be left out; `margin` is by how much it was beaten, and `against` the number to meet when it isn't the roll's own. `{target}`, `{self}` and `{actor}` show a name. `sum` is how a number adds up, shown on the roll's card under the text: `{ name, total, parts }`, where each part is one of `roll` (the name of a roll made before it), `add`, `times` or `divide` (which rounds down), worked out in order, with an optional `label` and `when`. A part that adds 0 or multiplies by 1 is left out. `total` is the rules' own number, so a test should hold the parts to it. A note may be a `sum` alone |

Every step may have `target` (`self`, `target`, `actor`, `side`, `all`, `group:<type>`, `game`, `within N`, `@name` for the
Entity whose id a name holds (VTTER-155), or `condition` for the
condition whose handler started the effect) and `when`. `side` is everyone on `self`'s
Side, `self` included, so one step reaches each of them once. `all` is everyone in play, on any Side (VTTER-308). `group:<type>` is the one group of that type `self`
belongs to, such as `group:crew`, and the step writes to it once ([Groups](README.md#groups)). Give coin to the crew
this way, never with `side`. `game` is for what belongs to the whole Game, such as Heat.

**Who is who.** Inside an effect that `apply` started, `self` is the Entity that step targeted, and `target` keeps its
meaning. A formula reads the Entity whose action started it all as `actor`, as in `actor.spellDc`. So a spell applies
`save-or-burn` to its target, and the target rolls its own save inside it.

**Conditions must exist.** `apply`, `remove` and `has()` may only name a condition the rule defines, or one it lists in
`uses`, such as `prone`.

**Events.** `changed:x` fires when the Property `x` changes, or the condition `x` is applied or removed. It waits until
the current effect finishes, then fires once for each Entity and Property. `rolled:x` fires after a roll of the DiceCheck
`x` settles and before its result is used. In a handler on `rolled:x`, or an action whose `trigger` is `rolled:x`, `roll`
names that roll: `roll.total`, `roll.natural` and `roll.margin` read it, `add` with `property: "roll"` adds to its total,
and `set` replaces it, as in rolling again. Nothing else may change a roll, and `x` must be a DiceCheck the game has.
A handler whose effect can set off its own event again is a loop. The checker lists
every loop, and refuses one whose handler has no `when` to stop it. When several handlers fire at once, the GameSet's
order decides; where it says nothing, the active Player's Entities go first, then the others' in seat order.

**No costs by hand.** Every cost goes through an action's `cost`, and every once-per limit through its `limit`. The
checker refuses:

- a step that spends a slot (`add` to `actions`, `bonusActions`, `reactions` …) or refreshes one (`set`): the economy
  refreshes slots, and a modifier on `slot:name` changes them
- a modifier on a slot written as a Property (`actions` rather than `slot:action`)
- a step that takes away a resource some action of the game pays with, such as Ember, Heat or a potion's uses
- a table row with a price in one of those resources (a spell's Ember) and no action that pays it, in the rule itself or
  granted for that row in the GameSet file. What an item holds (`uses`, `charges`) is stock, not a price

Across a whole game, because one rule may start what another defines, it refuses an effect that nothing starts, a
Property that is written and that no rule reads, and a name nothing defines ([shared definitions](#shared-definitions)).

The checker refuses an effect that applies or picks itself, directly or through another effect.

**Set by hand.** Whoever runs the table may set or clear any condition of the GameSet, for what no rule can tell, such as
a weakness that is in play. Rules read it like any other condition, as in `not has(countered)` in an action's `when`. The
engine's `setCondition` does it, and `changed:` handlers run.

## Local values

A step's `as` names a value that lasts until the end of its list of steps: the answer to `ask`, a `roll`'s result, or a
`set` with `as`. It is never stored on an Entity. To hand a value to another effect, use `with` on `apply`.

The checker refuses:

- a name read before the step that sets it
- a name used both as a local value and as a Property
- a Property that one effect overwrites with `set` and that only it, or the effects it applies, then read. That is a
  local value saved by mistake. A Property read before it is written, or added to, keeps its old value between uses and
  is fine.

```json
{ "effects": { "mend": [
    { "do": "roll", "as": "healing", "dice": "1d6" },
    { "do": "set", "as": "missing", "value": "maxGrit - grit" },
    { "do": "add", "property": "grit", "value": "min(healing, missing)", "target": "target" } ] } }
```

A roll kept with `as` also gives `.natural`, its kept main die, and `.margin`, its total minus `against`, as in
`attackRoll.natural == 1` or `attackRoll.margin >= 5`. The name alone is its total.

The draft didn't say what `move`, `ask` or an `apply` amount look like. The fields above are the smallest reading of it
and of the [paper tests](paper-tests.md).

## Modifiers and conditions

Added in round 2. A **modifier** is a lasting statement, where a step is something that happens once.

| Field | Means |
|---|---|
| `on` | A Property, or a roll as `roll:name` |
| `op` | `add`, `set`, `at-least`, `at-most`, `extra-dice`, `keep` (roll twice, keep `highest` or `lowest`) or `die-floor` |
| `value` | A formula. For `add` and `extra-dice` it may be dice, such as `1d4`, or dice taken away, such as `-1d4` |
| `when` | It holds only while this formula is true |
| `once` | That modifier ends after the first roll or value it changes. The rest of its condition stays |

A **condition** is `{ modifiers, handlers, bars, lasts }`. Applying it gives an Entity its modifiers and handlers until it is
removed, its `until` event happens, or its time is up. `until: "end-of-next-turn"` is the end of its holder's next turn: one given
during a turn of theirs, or while that turn waits beneath a card, outlasts it (VTTER-359). A condition applied by another condition or by a spell ends with
it, unless the rules say otherwise.

**A condition may bar a value from changing.** Each of its `bars` is `{ property, against, note }`: while it holds, no rule makes that Property
`less` (or `more`: a number, or how many rows a list has), as for a creature nothing can harm. The log gets the `note` instead.
Whoever runs the table may still put the value right by hand (VTTER-359).

**A condition carries its own values.** Who caused it, its DC, its chosen options and its counters are handed in with
`with` on `apply`. Inside the condition, and in any effect its handlers start, they are read as `condition.<name>` and
changed with `target: "condition"`. They are never written onto the affected creature as Properties. A **game condition** (named in the rules) belongs in the game's conditions table, and a **temporary
effect** (unnamed, made by one talent or spell) in the record that makes it. They work the same way.

**Order and stacking.** Each Property names how its modifiers combine: `sum`, `max`, `top` or `each`, as map Properties
do. On one Property, `set` applies first, then `add`, then `at-least` and `at-most`, and between two `set` modifiers the
one applied last wins. `roll:name` matches a roll of the
DiceCheck `name`, and `trait:name` every roll of a check with that trait, such as every `attack` ([Named checks](#dicechecks)). Dice added to a typed
damage roll take its type, unless the modifier names its own.

**Dice pools.** `extra-dice` on a `dice-pool` check adds its dice to the pool's count, and the pool's `keep` rule reads
them with the rest: a Blades "+1d" is `{ "op": "extra-dice", "value": "1d6" }`, one more die, and `-1d6` is one fewer.
On any other check it adds the rolled value to the total, as Bless adds `1d4`. A `dice-pool` may set `zero`, the dice
it rolls when the pool is empty: `{ "dice": "2d6", "keep": "lowest" }` for Blades.

```json
{ "conditions": { "blessing": {
    "lasts": { "count": 1, "unit": "minute" },
    "modifiers": [ { "on": "roll:attack", "op": "extra-dice", "value": "1d4" } ] } },
  "effects": { "bless": [ { "do": "apply", "condition": "blessing", "target": "target" } ] } }
```

## Action economies and actions

An **effect** is what happens. An **action** is what a creature (a player's, an NPC or a foe) chooses to do, paid for
from the game's action economy. An action may run an effect, but it isn't one.

### The action economy

Each GameSet declares one, or says it has none and why (`labels/gamesets/<source>.json` for the sampled games).

| Field | Means |
|---|---|
| `slots` | Name → `{ count, refresh, offTurn, shares }`. `refresh` is `start-of-turn`, `start-of-round` or an event the GameSet lists. `offTurn: true` can be spent outside your turn, as a reaction. `shares` names a slot that spending this one also spends, as an immediate action uses the next turn's swift action |
| `trades` | `{ give, get }`: spend one slot as another, such as an Action for a second Move |
| `composites` | Name → slots spent together, such as a full-round action spending a standard and a move action |
| `movement` | `{ property, amount, refresh }`, for a game where moving spends distance rather than a slot |
| `turnOrder` | `side-phases`, `initiative` or `free`, the turn orders the app has or will have; a GameSet also has `alternate-entities` and `card-hands` |
| `cards` | The deck and hands of [`card-hands`](#card-hands) |
| `pool` | `{ property, clears }`: a [dice pool](#dice-pools) a turn spends instead of slots, and the event that empties it. An economy has slots, a pool, or both |
| `firstSide` | `{ lowest: <Property> }`: under `alternate-entities`, the Side whose Entities have the lowest total goes first each round. Ties are rolled off |

A condition changes the economy with a modifier on `slot:name`, such as `{ "on": "slot:action", "op": "add", "value": -1 }`.

| Game | Economy |
|---|---|
| Emberreach | An Action, a Fast action and a Move each turn, a Reaction each round; an Action can be traded for a Move or a second Fast action (core rules §6.2, v0.5). Side phases |
| D&D SRD 5.2.1 | An Action, a Bonus Action, a Reaction and one object interaction a turn, and movement up to Speed. Initiative |
| Dungeon World | None: a move starts when the fiction matches its trigger, and nothing is spent |
| Blades in the Dark | None: a player picks one of 12 rated actions to roll. They are a table |

Tested with made-up fixtures only: three interchangeable actions and a reaction, and standard, move, swift and
immediate actions with a trade and a full round. No source with those economies is approved.

### Card hands

Under `turnOrder: card-hands`, cards drawn from a deck set who acts when: one card is one turn, and the highest card goes
first, whatever its Side. `actionEconomy.cards` sets it, and `app/src/engine/gameset/cards.ts` runs it.

| Key | Means |
|---|---|
| `deck` | `{ ranks, suits, jokers }`, ranks and suits lowest first. A suit breaks a tie; jokers rank above every card. The deck is shuffled when a battle starts, and the discards when it runs out |
| `draw` | `{ check, base, gain, max }`. Each hand draws `base`, then makes the DiceCheck once: each `{ margin, cards }` whose margin it reaches adds its cards, up to `max` |
| `sleeves` | Cards a hand may hold back. A held card carries over, and interrupts a turn between actions if it outranks the card being played; at equal rank it beats a card from a hand |
| `openSides` | Sides whose hands everyone sees. Any other Side's cards are hidden from the rest. A held card is face down to every other Side, open or not |
| `passSides` | Sides who may pass cards within the limit. Left out, they are the `openSides` |
| `sharedSides` | Sides where identical Entities share one hand. Each acts once a round across its cards, and all who are left act on its last |
| `bonusTrait` | On a shared hand's cards after the first, one Entity may also take one action with this trait |
| `hands` | `{ when, fixed, fullTurns, perOpposing, last, extraTurn }`, read on the hand's first Entity; every rule that holds applies. `fixed` draws with no check; `fullTurns` acts whole on every card, with no limit; `perOpposing` adds a card for every so many opposing Entities (round up); `last` plays after every other card; `extraTurn: { property, cost, back }` buys one more turn a round from a game Property, and `back`, if there is one, names the game Property that gets what was paid (a bag) |
| `follower` | An Entity Property naming another Entity: it draws no cards, and acts once a round on one of that Entity's |
| `again` | An Entity Property counting the whole turns it still takes straight after the one it is on, on the same card. No card interrupts until they are over (VTTER-359) |
| `jokers` | `{ onPlay, held }`, an effect for each Side: `onPlay` on an Entity taking a turn on a joker, `held` one use on a target in the round the joker was drawn |
| `surprise` | For each Side that may still draw when surprised, how many cards a successful draw check gives it in the surprise round (round 0) |
| `combos` | `{ ranks, sides, suits, rank, jokers }`: two cards of one of `ranks` (or two jokers, with `jokers`), held by two Entities of a Side, played together as one turn with a finisher. `sides` lists formulas for each Side that may, one of which must hold for both. `suits` gives a cell for each rank by suit, `rank` one by rank, `jokers` one. A cell is `{ each, finisher }`: effects run on both, and on the finisher, as each one's turn begins, with `target` the other of the pair. Each card adds its suit's cell |

A GameSet with no published version yet keeps these in `data/gamesets/<id>/turns.json`, under the version file's own
keys (`turnOrder`, `sides`, `properties`, `tables`, `diceChecks`, `conditions`, `effects`, `actionEconomy`), which
`npm run gameset -- check` holds to the same checks.

The check, effects, Sides, follower Property and game Property it names must exist. Numbers are literals, as elsewhere
in a version file.

A round runs: every hand draws, cards are played, held or passed, then the round ends. A card's Entities each take a
turn, with the usual `start-of-turn` and `end-of-turn` events. A bonus action fires `start-of-bonus`, listed in `events`, so a rule can give it what
a turn's start would (VTTER-155). The state holds every hand and the deck, so send anyone
but whoever runs the table only `cardView`'s result.

### An action

| Field | Means |
|---|---|
| `cost` | `{ slots, pay, overdraw }`. `slots` come from the economy, and the checker refuses one it doesn't have. `pay` takes Properties away (`{ "ember": 3 }`), removes a matching row (`{ "slots": { "row": { "level": "slot" } } }` for a spell slot), or spends one die of a pool showing at least a value (`{ "dice": { "atLeast": "weapon.charge" } }`), which the player picks. It is checked and spent once, before anything runs, and an action that can't be paid isn't offered |
| `overdraw` | An effect run for what you can't pay, when the game lets you pay anyway, as Emberreach's Guttering does |
| `effect`, `steps` or `builtIn` | What it does. `builtIn` is `move` or `attack` the app's way, or `manual`: the app shows the rule and a person resolves it |
| `traits` | Names other rules can read, such as `attack`, `move`, `spell` or `ritual` |
| `timing` | `own-turn` (the default), `off-turn`, `any-time` (on anyone's turn, with no trigger), `downtime` or `exploration` |
| `trigger` | The event it answers. Required for an action taken off your turn or with an `offTurn` slot |
| `when` | It is offered only while this is true, as in `has(target, down)` |
| `limit` | `{ count, per }`, per `turn`, `round`, `battle`, `scene`, `session`, `rest`, `day` or an event. This replaces a flag a rule sets and checks by hand |
| `many` | `{ before, then }`, both optional effects: the action is aimed at any number of targets. `before` runs once, the action's own effect once for each target, then `then` with their number as `amount`. Its cost is paid once (VTTER-155) |
| `self` | `true`: whoever takes it may aim it at themselves too. Without it, the targets are everyone else (VTTER-359) |
| `grantedBy` | `basic` for every creature, or one `{ kind: name }`, such as `{ "talent": "Taunt" }` or `{ "spell": "Bane" }` |
| `time` | `{ count, unit }` for an activity outside a battle, such as a spell that takes a minute to cast |
| `area` | `{ shape, from, …parameters }`: a row of the game's `areas` table and exactly its parameters ([Areas](#areas)) |
| `instance` | `{ table, as }`: the action belongs to one live instance of that table, such as a potion, and reads it by `as` |
| `each` | `{ in, as }`: the action is offered once for each row of the Entity's `table` Property `in`, such as each weapon it carries, and reads that row by `as` (`weapon.charge`). Its `limit` counts per row (VTTER-133) |
| `points` | `{ budget, pieces, extra? }`: what the action is worth, for whoever writes the rules. `pieces` are whole numbers by name, `budget` names one of the GameSet's `budgets`, and `extra` raises or lowers it. The check warns when the pieces add up to more. Play never reads it (VTTER-176) |

The table engine pays a number or formula in `cost.pay` from the Entity's Property, and offers the action only if it can
be paid in full. It doesn't yet run `overdraw`, `slots` or a `limit` per anything but a turn, round, battle, scene or session. A session's count is handed to the next battle (VTTER-185).

`has()` takes an Entity first when it asks about another: `has(target, down)`.

`npm run rules -- actions <game> [kind=name …]` builds a character from the GameSet's `choices` and its tables and lists
what it can do on its turn, off its turn and outside a battle, with costs. It works out no numbers.

```json
{ "actions": { "taunt": {
    "cost": { "slots": { "action": 1 }, "pay": { "ember": 1 } },
    "builtIn": "manual", "grantedBy": { "talent": "Taunt" } } } }
```

**Where an action lives.** In the record of the rule that grants it: a talent's action is in the talent's record. A
GameSet file keeps only the action economy and the basic actions every creature has. **Using an item is an action**,
costing what that game says item use costs (a Fast action in Emberreach, core rules §4). Where a game doesn't say, the
action records a `cost` gap.

## Features

A **feature** is what a creature gains and keeps until something removes it: a class feature at a level, a feat, a
talent. It is `{ actions, modifiers, handlers }`, in a game's `features`, and `apply` with `feature` grants it.

```json
{ "features": { "steady-hand": {
    "modifiers": [ { "on": "roll:ranged-attack", "op": "add", "value": 1 } ] } },
  "handlers": [ { "on": "level-up", "when": "level == 3", "apply": [
    { "do": "apply", "feature": "steady-hand" } ] } ] }
```

An invented example. A grant from class progression reads the progression table instead of a handler for each level
(VTTER-147).

## DiceChecks

A game's roll types are written apart from its rules, in `tools/importer/labels/rolltypes/`.

| `type` | Needs | Other fields |
|---|---|---|
| `add-and-beat` | `dice`, `against` | `add`; `bands` read the total minus `against` |
| `result-bands` | `dice`, `bands` | `add` |
| `dice-pool` | `dice`, and `keep` (`highest`, `lowest`, `all`) or `count` | `bands`, `again`, `zero` |
| `roll-under` | `dice`, `against` | `bands` |
| `custom` | `faces`, `dice` | `bands`, `count` |
| `manual` | Nothing | A person enters the result, and the log records who |

These six are all the types. Every roll fires `rolled:<check>` before its result is used, and gives `.total`,
`.natural` and `.margin` to a rule that keeps it with `as`.

**Named checks** (design round 2, section 3.2). A check may carry `traits`, such as `attack`, `melee`, `ranged`,
`spell`, `weapon`, `area` or `save`, each game using its own, and a `resolution`: `attack-roll` (the roller against a
defense) or `save` (each target against a DC). A check with the trait `attack` or `save` must say how it resolves. A
rule that cares about every roll of a kind matches the trait: a modifier `on: "trait:attack"`, a handler or action on
`rolled:trait:save`. A trait no check of the game has is refused. A check may read values the rule binds just before
the roll, such as a save's `dc` or an ability check's `bonus`. A d20 check that adds nothing is a warning.

```json
"ranged-spell-attack": { "type": "add-and-beat", "dice": "1d20", "add": "spellAttack", "against": "target.ac",
  "traits": ["d20-test", "attack", "ranged", "spell"], "resolution": "attack-roll" }
```

## Dice pools

Added by VTTER-133 for games that spend dice rather than slots ([decision](../decisions/2026-12-04-dice-pools-and-hex-facing.md)).
A `pool` Property holds rolled dice as the faces they show. A `dice-pool` check with `keep: "all"` keeps every die, a
`roll` step's `into` puts them in the pool, and a kept roll's `.again` counts the dice its `again` added. The economy
names the pool and the event that empties it, and an action pays one die of at least a value. Fissionbreak pulls Rods
and spends them on Systems this way:

```json
{ "diceChecks": { "pull": { "type": "dice-pool", "dice": "pull d6", "keep": "all", "again": 6 } },
  "effects": { "activate": [
    { "do": "ask", "who": "player", "as": "pull", "min": 0, "max": "rods + overpullMax" },
    { "do": "roll", "check": "pull", "as": "pulled", "into": "dice" },
    { "do": "add", "property": "flux", "value": "pulled.again" } ] },
  "actionEconomy": { "turnOrder": "alternate-entities", "pool": { "property": "dice", "clears": "end-of-turn" } },
  "actions": { "vent": { "cost": { "pay": { "dice": { "atLeast": "ventDie" } } }, "limit": { "count": "ventLimit", "per": "turn" },
    "steps": [ { "do": "add", "property": "flux", "value": "-ventFlux" } ], "grantedBy": "basic" } } }
```

`set <pool> []` empties a pool, as a Scram does. That isn't a cost paid by hand.

**Places on the map** are formula functions the app's code supplies (ADR 0014, point 11): `distance(a, b)`,
`arc(a, b)`, `sees(a, b)` and `terrain(a, 'cover')` ([formulas](formulas.md)). An action whose `when` reads `target` is
offered at each Entity for which it is true, so "a target in your front arc, within Range, that you can see" is a `when`.
The [rating](#rating) below measured the format before these, so its `spatial` counts are unchanged.

## Shared definitions

A game defines things once in its core rules, and its other rules refer to them by name (design round 2, section 3).
`tools/importer/labels/shared/<game>.json` holds them for each labeled game: `properties` (the game's own), `groups`,
`formulas`, `tables`, `effects` and `conditions`, in the shape a GameSet version holds them. Each entry is labeled like
a record, with the `locator` of the rule it comes from, `coverage` and `gaps`, and stays out of the sample's numbers.
`none` says which kinds the game has none of (`areas`, `weapons`, `hazards`, `clocks`, `items`, `attacks`), and why.

- **Derived stats are formula Properties of the creature table** (`object: "entity"`), worked out from that creature's
  other Properties and read as `actor.<name>` or `target.<name>`: `actor.spellDc`, `target.ac`, `<ability>Save`.
  Game-level `formulas` hold only values that belong to no one creature.
- **Every name must resolve**: to a local value, a value handed in by `apply`, a formula, a table and its column, or a
  declared Property. An effect nothing starts and a Property a rule writes that nothing reads are refused too.
- **`readBy`.** A labeled third-party game may declare a Property with `readBy: "<locator>"`, naming the rule outside
  the sample that reads it. It fails as stale once a sampled rule reads the Property, and it is refused in our own
  games and in a GameSet version, which need a real reader. An action added only so an effect has a starter carries
  `added: { locator, coverage, gaps }`. `npm run rules -- report` lists both.
- **Our own numbers point at `/data`.** In a shared file of our own work, every number but 0 has a pointer in `data`
  (`"tables.hero.properties.level.max": "character.json#levels.max"`), checked by `npm test`.
- **Publishing.** Shared definitions belong to one GameSet. `npm run gameset -- publish` copies them into a version file
  without their labels; only our own work is published.

### Areas

An `areas` table has one row per shape, with `parameters` (names separated by spaces), `origin` and `includesOrigin`.
An action, or a `roll` or `apply` step, refers to a shape and gives exactly its parameters:
`"area": { "shape": "cone", "from": "self", "length": 30 }`. `from` is `self`, `target` or `within N`. Who is inside
stays `spatial`, and doing something to each of them stays `repeat`.

### Weapons, hazards and items

A `weapons` table gives each weapon's damage die and attribute (and flags such as `light` or `versatile`), and a
creature's `weapon` is a `reference` to it, so damage reads `weapon.damageDie` and `weapon.attribute`. A `hazards` table
gives each hazard's trigger, damage per unit, maximum, damage type, condition and mitigation. An `items` table gives
each item's type, rarity, attunement and uses.

### Live instances

A GameSet's tables are fixed definitions of kinds. What changes in play, such as a clock's ticks or a potion's uses
left, belongs to a **live instance** of a row, made during play and stored with the campaign, never in the GameSet. A
table lists those Properties in `instance`. An int's `min`, `max` or `default` may be a formula over the row's columns.
With no default, the Property is set when the instance is made, as a clock's name is.

```json
"clocks": { "properties": { "kind": { "type": "string" } },
  "rows": { "faction": { "kind": "faction" } },
  "instance": { "segments": { "type": "int", "min": 1 }, "ticks": { "type": "int", "min": 0, "max": "segments", "default": 0 } } }
```

A rule reaches an instance through a local, never through the table: `{ "do": "ask", "who": "gm", "from": "clocks",
"as": "clock" }` and then `{ "do": "add", "property": "clock.ticks", "value": 3 }`. An item's own action names its
instance: `"instance": { "table": "items", "as": "item" }`, then `"pay": { "item.usesLeft": 1 }`. Making or removing
an instance is the GM's tool, or the `entity` gap.

## Rating

The rubric was written before the first label. Points the rules showed to be unclear were added while labeling, and are
included here. Each rule is read on its own. In round 2, a gap the new constructs close no longer counts. **Round 3
rates against the current format**: everything this document describes, including VTTER-131's constructs and
VTTER-132's shared definitions, named checks, areas and live instances.

| Coverage | Means |
|---|---|
| `full` | Every mechanical part is written in the format, and carrying it out needs no judgment |
| `partial` | At least one part is written, and at least one is left to a person |
| `manual` | No mechanical part is written. The rule is `null` |

How the line was drawn:

- **Starting a rule is allowed.** A Player choosing to cast, use or invoke it is not judgment. It is declared as an
  [action](#action-economies-and-actions).
- **Judging the result is a gap.** So is an open answer such as "ask a question and the GM answers".
- **Data is a rule.** A table row whose values all fit columns is `full`. A cell that states a mechanic is rated as one.
  An entry with a stats header (a spell's level, range and duration, an item's rarity, a monster's tags) gets a row of
  those values in our own columns, as well as steps for what it does. A list, such as a monster's tags, becomes a
  column for each value.
- **No invented flags.** Setting a Property counts only when the rule, or a named rule of the game in `uses`, reads it.
  Storing `hasAdvantage` for nothing to read writes nothing.
- **`uses` can't stand in** for any part of the rule being rated.
- An entry holding several rules is rated for the one it is named after. An entry that is a list of rules, such as a
  list of talents, is rated for all of them.
- **A bonus or penalty to a roll is a modifier.** A lasting or conditional one, such as "+1d when you Command a frightened
  target", is a modifier with a `when`. One for the next roll only, such as a Plunder given to someone, is a condition
  whose modifier has `once`. Disadvantage is `keep` `lowest`. These were `roll-change` in round 1.
- Extra damage added to another damage roll is an `extra-dice` modifier on that roll, never a second damage step: a
  second step would be a second hit, which in Emberreach can cause a second Wound. If the extra dice have their own
  damage type, that type is `parameter`.
- **Still `roll-change`:** a lasting change to other creatures' rolls against the holder, such as "others have
  Disadvantage on attacks against it", because a modifier changes only its holder's rolls. A natural roll, a reroll and
  a change to a roll already made (anyone's) are written (VTTER-131, table below), and so is a die whose size is a
  Property (`"dice": "weapon.damageDie"`, VTTER-132).
- A limit on use, such as "once per battle", is an action's `limit`. Where none can be written, it is `cost`. A flag that
  only guards the step that sets it limits nothing.
- **Starting a rule is part of it.** A spell's casting time is its action's cost, and a reaction's trigger is the
  action's `trigger`. A reaction that changes something already happening keeps the `interrupt` gap (rounds 1 and 2;
  see below).
- A permanent gain made once, such as +1 to an Attribute, is a plain `add`. A bonus that can end, or that holds only
  while something is true, is a `modifier`.
- The format has no range and no way to choose a target by place, so a rule limited by distance, sight or area shape
  is `spatial`. `within N` covers only a circle around `self`.
- Text that changes no state, roll or permission (examples, flavor, advice) isn't a rule. It was skipped, listed with the
  reason in `labels/skips.json`, and replaced by the next in the sample order.

**From the relabel in VTTER-131 ([changelog](../../tools/importer/labels/changelog.md)),** the [2026-12-03 decision](../decisions/2026-12-03-gameset-effect-rules.md)
closes these gaps. Rounds 1 and 2 keep the ratings they were measured with.

| Was | Now written as |
|---|---|
| `roll-change` for a natural roll or a margin | `.natural` and `.margin` on a kept roll |
| `roll-change` for a reroll, or a change to a roll already made (someone else's included) | An off-turn action triggered by `rolled:<check>` |
| `interrupt` for a change to a roll already made | The same. Preventing or replacing any other event keeps `interrupt` |
| `grant` for a class feature, feat or talent | `apply` with `feature` |
| `choice` for a pick from a list limited by a rule | `ask` with `from` and `filter` |
| A Property written on the creature for a condition's DC, source or counters | `with` on `apply`, read inside the condition |

## Gaps

Every `partial` or `manual` rule names why.

| Code | The format can't |
|---|---|
| `judgment` | Decide it: a person must |
| `narrative-outcome` | Hold the result: it is information or a story change |
| `modifier` | Keep a lasting or conditional change to a number. Round 2 closes most of this |
| `roll-change` | Change a roll: reroll, extra or removed dice, automatic result, naturals or margins |
| `interrupt` | Act before another event finishes: reaction, prevention, replacement |
| `duration` | Last a span of time or a count of rounds that no event ends |
| `trigger` | Name or filter the moment it starts |
| `spatial` | Express areas, range, sight, position or terrain |
| `entity` | Create, replace or control an Entity or item |
| `choice` | Pick several things, or from a list built during play |
| `grant` | Give an Entity a rule, ability, tag or permission |
| `repeat` | Repeat for each of several targets or dice |
| `rule-change` | Change how another rule works |
| `cost` | Express a price or limit on use |
| `parameter` | Hand an effect a value other than `amount`, such as a damage type |
| `turn-order` | Say who acts when. The GameSet picks from turn orders the app has built |

## A record

One for each rule, in `tools/importer/labels/records/<source>.json`: `id`, `sourceId`, `license`, `attribution`,
`category`, `locator`, `sha256` of the source text, `coverage`, `gaps`, `note`, `rule`, `draft`, `labeledBy`, `reviewed`.

**Third-party records hold no rule text.** The text stays in the git-ignored `sources/` folder. Notes are in our own
words, and `npm run rules -- verify` refuses a record that repeats eight words in a row from its source.

## Example

An invented rule, "a healing draught restores 1d6 Grit, never above your maximum":

```json
{ "effects": { "drink": [
    { "do": "roll", "as": "r", "dice": "1d6" },
    { "do": "set", "property": "grit", "value": "min(maxGrit, grit + r)" } ] } }
```

Rating: `full`. If the draught also let its drinker "shrug off one fear of the GM's choosing", it would be `partial`
with `judgment`.
