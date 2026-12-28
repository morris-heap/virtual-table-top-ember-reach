# Effects: rules as PropertyTables (VTTER-130, settled by VTTER-131)

How a GameSet says what happens, without code. Back to the [object model](README.md). Worked examples are in the
[paper tests](paper-tests.md), and the exact fields are in [the rule format](rule-format.md). **Nothing here is built.**
The rules on this page were settled on [2026-12-03](../decisions/2026-12-03-gameset-effect-rules.md). The JSON field
names can still change when VTTER-132 builds the schema.

A GameSet is **only PropertyTables**: data, effects, DiceChecks, turn order and setup. The app stores and checks the
tables, works out formulas, and carries out a small fixed set of basic actions. Who may see and change what stays in code.

## Actions, effects and setup choices

| Word | Means | Example |
|---|---|---|
| **Action** | What a creature chooses to do, and what it pays: slots from the action economy, resources, a limit on use | Cast Reach Lance: an Action and 3 Ember |
| **Effect** | A named list of steps that run. It need not happen *to* anyone: rolling a Wound is an effect | `damage`, `wound`, `break-check` |
| **Setup choice** | Data for character creation or level-up, chosen once: a kit's weapon, a background, a subclass | A Flamekeeper's kit |

An effect starts from an action, a handler (on an event), a condition, or another effect. One that nothing starts never
runs, so either it isn't needed or an action is missing.

## Basic actions

An effect is a list of steps, done in order. Each step is one basic action. There are nine, and a game that needs a
tenth is the only case that needs new code.

| Action | Does |
|---|---|
| `set` | Give a Property a value |
| `add` | Add to a number, or add a row to a table |
| `roll` | Make a DiceCheck and keep the result under a name |
| `pick` | Choose the next effect from a result: by bands, or by a row of a table |
| `apply` | Run another effect, start a condition, or grant a feature |
| `remove` | End a condition, take a feature away, or remove a row |
| `move` | Change an Entity's position |
| `ask` | Let a Player or the GM choose, and wait for the answer |
| `note` | Show the GM text to apply by hand, and log it, without waiting, or say how a roll came out ([2026-12-08](../decisions/2026-12-08-note-action.md)) |

Any step may also have:

| Part | Means |
|---|---|
| `target` | Who it happens to: `self`, `target`, `within N`, `side`, `all`, `group:<type>` (`self`'s group of that type, once), `game`, or `condition` (the condition whose handler started the effect). Default `self`. `within N` leaves out `self` |
| `when` | Do the step only if this formula is true |
| `until` | For `apply`: the event that ends it, or `end-of-next-turn` |
| `as` | For `roll`, `ask` and `set`: keep the result as a local value for the rest of the effect, never on an Entity |

Named effects such as "damage" are tables in the GameSet, not built into the app. Emberreach's damage uses Grit and
Wounds. Fissionbreak's uses Hull and Armor.

## Modifiers, conditions and features

Steps happen once. Many rules instead **state** something that holds for a while.

- A **modifier** changes a Property or a roll while its subject has it.
- A **condition** is a bundle of modifiers and handlers that can end by itself. A **game condition** is one the rules
  name, such as Prone, Poisoned or Down, and it lives in the GameSet's conditions table. A **temporary effect** is an
  unnamed timed bundle that a talent or spell makes, such as Battle Trance or Bless. Both work the same way.
- A condition **carries its own values**: who caused it, its DC, the options chosen, its counters. They are handed in
  with `with` and never written onto the creature as Properties. Its handlers change them with `target: "condition"`.
- A **feature** is a bundle of actions, modifiers and handlers that a creature keeps until something removes it, such as
  a class feature gained at a level. `apply` with `feature` grants it.

## Formulas

Arithmetic, comparisons, `and` / `or` / `not`, `min`, `max`, `floor`, `ceil`, `abs`, `if`, `lookup` (a table row),
`count` (rows, optionally matching a value) and `has` (a condition is active). A formula reads Properties and never
changes them. There is no user scripting. We use our own parser. The grammar, and why we chose it over CEL, are in
[formulas](formulas.md).

## Limits

These stop tables from turning into a programming language:

- No loops.
- No effect may `apply` or `pick` itself, directly or through another effect. The GameSet check refuses the cycle.
- An event may lead back to the same effect: a Breach changes Flux, which is what starts a Break check. The GameSet check
  **lists** these for review, and each handler's `when` must be what stops them: one with no `when` is refused.
- An action may take at most **200 steps** and roll at most **100 dice**, counting every event it sets off and every die
  rolled again. One aimed at many targets has 200 steps for each of them, and 200 for what comes before and after
  ([decision](../decisions/2026-12-28-steps-for-each-target.md)). An action that reaches either limit is undone in full and reported, never left half applied.

## Events and durations

- A **handler** is `{ on, when, every, apply }` on a table: when the event happens and the formula is true, apply the
  effect. `every` is `each` (the default), `once`, `once-per-entity` or `once-per-round`.
- **One list of events.** The app supplies the map's triggers (`enter`, `leave`, `start-of-turn`, `touch`), with the
  frequencies above, from `data/map.json`, so map Properties (VTTER-110) and effects share them. It also supplies
  `changed:<name>` and `rolled:<check>`. The GameSet names the rest in `events`, such as `phase-start`,
  `activation-end`, `scene-end` and `hit`.
- `changed:<name>` fires when a Property changes or a condition is applied or removed. It waits until the current effect
  finishes, then fires **once per Entity and Property**. Three changes to Flux in one attack make one Break check.
- `rolled:<check>` fires after a roll's dice settle and **before** its bands, damage or result are used. An off-turn
  action triggered by it may add to the total or roll again. This is how a rule changes a roll that already happened,
  such as a reaction that turns a hit into a miss.
- A condition ends at its `until` event, when its `for` time is up, or when something removes it. With none of these,
  it lasts until something removes it. A condition applied by another condition or by a spell ends with it, unless its
  rule says otherwise. `once` on a modifier ends that modifier only.

## Order and stacking

- Each Property names how its modifiers combine: `sum`, `max`, `top` or `each`, the same rules map Properties use
  ([properties.md](../map-model/properties.md)).
- On one Property, `set` modifiers apply first, then `add`, then `at-least` and `at-most`. Between two `set`
  modifiers, the one applied last wins.
- Extra dice added to a typed damage roll take that roll's type, unless they name their own.
- When several handlers fire at once, the GameSet's order decides. Where it says nothing, the active Player's Entities
  go first, then the other Players' in seat order, and each Player orders their own.

## Waiting for a Player

`ask`, and a `roll` that belongs to a Player, pause the action. The paused step is saved in the Game, so a reload or a
lost connection doesn't lose it, and it has no time limit. The GM may answer for a Player who is away, or the Host in a
Game with no GM. The log records who answered.

## Log, undo and overrides

Every step is logged with its before and after values, and the formula terms behind each total. The log:

- is the source of the Roll Log, and explains why a total is 17
- lets an action be undone. Undo replays the log back to before the action, so it also reverses everything the action
  set off. Actions are undone latest first, one at a time
- records an override: a result changed by hand

| Game | May undo | May override |
|---|---|---|
| With a GM | The GM, any action | The GM. The app warns and never blocks |
| With no GM | A Player, their own latest action if nothing has happened since. Anything else needs every other Side to agree | Every other Side agrees |
| Solo | The Player, alone | The Player, alone |

## Dice

A DiceCheck is one of six types: `add-and-beat`, `result-bands`, `dice-pool`, `roll-under`, `custom` (custom dice and
card draws) and `manual`. A `manual` result is entered by a person, for a roll that needs judgment, and the log records
who entered it. VTTER-103 tried these against four games: see the [results](rule-format-results.md).

- A roll kept with `as` gives its `.total`, its `.natural` (the kept main die) and its `.margin` (the total minus
  `against`), so a rule can read a natural 1 or a margin of 5.
- A `dice-pool` may say what it rolls with no dice in the pool, as `zero`.
- `extra-dice` on a `dice-pool` adds dice to the pool. On any other type it adds the rolled value to the total.
- A die whose size is a Property, such as a weapon's damage die, waits for the weapons table (VTTER-132).

**The GameSet chooses who rolls.** Battles between Players use **server-rolled dice**, so a result can't be faked, and the
3D dice tray may animate it. Co-op games, Emberreach included, may trust the dice a player rolls on their own device.

## Hidden information

Filtering the map is not enough. Every log entry, roll, total and `ask` has an **audience**, and the API filters it by
Side and by GM role. A hidden unit must not show through a number, a name or a gap in the log.

## Live play

- Live state is stored with the Game, apart from saved heroes and maps. A DynamoDB item is capped at 400 KB.
- Each change is numbered. A change made from an older number is refused, and the app retries on the fresh state.
- How updates reach players (polling or WebSockets) is VTTER-87's decision.

## Performance

- A GameSet version never changes. The app downloads it once and keeps it.
- Free GameSets ship with the app and API, as `/data` does, so a rule needs no database read. One that isn't free would
  come from the API ([ADR 0014](../adr/0014-gamesets-and-property-tables.md), point 14).
- Read each formula once, when the GameSet loads.
- Recalculate only what depends on a changed Property, and save only changed Properties.
- **Sight, pathfinding and map drawing stay in code.** Tables supply their numbers.

## Checking a GameSet

CI checks every GameSet: each row, table, effect and event it names exists, types match, no effect cycle, every formula
reads, and old versions still load. It warns about an effect that nothing starts and a Property that no rule reads.
Emberreach's current engine and its tables run the same cases side by side until the results match.

## Screens

Labels, grouping, order and help text are Properties of the definition, so the sheet is drawn from it. A GameSet that
needed its own sheet screen would not be mostly data.
