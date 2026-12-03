# Effects: rules as PropertyTables (VTTER-130)

How a GameSet says what happens, without code. Back to the [object model](README.md). Worked examples are in the
[paper tests](paper-tests.md). **Nothing here is built, and the JSON is a draft.**

A GameSet is **only PropertyTables**: data, effects, DiceChecks, turn order and setup. The app stores and checks the
tables, works out formulas, and carries out a small fixed set of basic actions. Who may see and change what stays in code.

## Basic actions

An effect is a list of steps, done in order. Each step is one basic action.

| Action | Does |
|---|---|
| `set` | Give a Property a value |
| `add` | Add to a number, or add a row to a table |
| `roll` | Make a DiceCheck and keep the result under a name |
| `pick` | Choose the next effect from a result: by bands, or by a row of a table |
| `apply` | Run another effect, or start an Effect / Condition |
| `remove` | End an Effect / Condition, or remove a row |
| `move` | Change an Entity's position |
| `ask` | Let a Player or the GM choose, and wait for the answer |

Any step may also have:

| Part | Means |
|---|---|
| `target` | Who it happens to: `self`, `target`, `within N`, `side`, `game`. Default `self`. `within N` leaves out `self` |
| `when` | Do the step only if this formula is true |
| `until` | For `apply`: the event that ends it |
| `as` | For `roll`, `ask` and `set`: keep the result as a local value for the rest of the effect, never on an Entity |

Named effects such as "damage" are tables in the GameSet, not built into the app. Emberreach's damage uses Grit and
Wounds. Fissionbreak's uses Hull and Armor. A game that needs a new **basic action** is the only case that needs new code.

## Modifiers and conditions

Steps happen once. Many rules instead **state** something that holds for a while. A **modifier** changes a Property or a
roll while its subject has it, and a **condition** is a named bundle of modifiers and handlers that can end by itself.
Both were added by the [rule format spike](rule-format.md#modifiers-and-conditions) (VTTER-103), which also lets `apply`
hand named values to an effect and `ask` offer the rows of a table. The exact fields are in
[the rule format](rule-format.md).

## Formulas

Arithmetic, comparisons, `and` / `or` / `not`, `min`, `max`, `floor`, `abs`, `if`, `lookup` (a table row),
`count` (rows, optionally matching a value) and `has` (a condition is active). A formula reads Properties and never
changes them. There is no user scripting. The grammar, and the comparison with other designs, are in
[formulas](formulas.md).

## Limits

These stop tables from turning into a programming language:

- No loops.
- No effect may `apply` or `pick` itself, directly or through another effect. The GameSet check refuses the cycle.
- An event may lead back to the same effect: a Breach changes Flux, which is what starts a Break check. The GameSet check
  **lists** these for review, and each handler's `when` must be what stops them: one with no `when` is refused. The step cap is the backstop: an action
  that hits it is undone and reported, never half applied.
- An action, counting every event it sets off, may take at most 200 steps and roll at most 100 dice, counting dice rolled again.

## Events and durations

- A **handler** is `{ on, when, every, apply }` on a table: when the event happens and the formula is true, apply the
  effect. `every` is `each` (the default), `once`, `once-per-entity` or `once-per-round`.
- The app supplies the map's triggers (`enter`, `leave`, `start-of-turn`, `touch`) and `changed:<name>`, for a
  Property that changes or a condition that is applied or removed. Trigger and
  frequency names are the ones in `data/map.json`, so map Properties (VTTER-110) and effects share one list.
- The GameSet names the rest, such as `phase-start`, `activation-end`, `scene-end` and `hit`.
- `changed` events wait until the current effect finishes, then fire **once per Entity and Property**. Three changes to
  Flux in one attack make one Break check.
- A condition ends at its `until` event or when its time is up. With neither, it lasts until something removes it.

## Order and stacking

- Each Property names how modifiers combine: `sum`, `max`, `top` or `each`, the same rules map Properties use
  ([properties.md](../map-model/properties.md)).
- When several handlers fire at once, the GameSet's order decides. If it doesn't say, the active Player's Entities go
  first, then clockwise, and each Player orders their own.

## Waiting for a Player

`ask`, and a `roll` that belongs to a Player, pause the action. The paused step is saved in the Game, so a reload or a
lost connection doesn't lose it. The GM may answer for a missing player, or the Host in a Game with no GM. The log
records who answered.

## Log, undo and overrides

Every step is logged with its before and after values, and the formula terms behind each total. The log:

- is the source of the Roll Log, and explains why a total is 17
- lets the GM undo an action, as VTTER-110 requires
- records an override. The app warns and never blocks a GM. In a Game with no GM, an override or undo needs the other
  Sides to agree *(proposed)*

## Dice

A DiceCheck must be able to describe different roll types: add and beat a target, result bands, dice pools, roll-under,
custom dice and card draws, with a manual result for a roll that needs judgment. VTTER-103 tried this against four games:
see the [results](rule-format-results.md). Naturals, margins on top of a die, a dice pool of zero and dice that change
size are not yet written.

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
reads, and old versions still load. Emberreach's current engine and its tables run the same cases side by side until the
results match.

## Screens

Labels, grouping, order and help text are Properties of the definition, so the sheet is drawn from it. A GameSet that
needed its own sheet screen would not be mostly data.
