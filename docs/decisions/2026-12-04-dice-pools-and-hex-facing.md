### 2026-12-04 — Dice pools, numbers asked for, hex facing, and the table engine (VTTER-133)

**In short:** No game's rules change. New: a `pool` Property, `roll … into`, `keep: all`, `.again`, a pool economy paid `atLeast` a face, `ask` for a number, an action `each` row of a table Property, map functions `distance`, `arc`, `sees`, `terrain`, movement `hex-facing`, `removedWhen`, turn and round events, `firstSide`. The app's table engine refuses what it hasn't built. Fissionbreak 0.1.0 is published, its numbers in `data/fissionbreak.json`. §10's battle tables aren't reproduced (open question).

**Decision:** Product design for GameSets. No game's rules change: Emberreach stays at **v0.6** and Fissionbreak at
**v0.1**. The rule format and the schema widen just enough to write Fissionbreak's activation, and the app gains its
first **table engine** (`app/src/engine/gameset/`), which runs a GameSet's rules with no code for any game. Fissionbreak
**0.1.0** is the first published GameSet version. Details: [rule format](../object-model/rule-format.md),
[schema](../object-model/schema.md), [formulas](../object-model/formulas.md).

1. **Dice pools.** A Property type **`pool`** holds rolled dice as their faces. A `roll` step's **`into`** keeps every
   die in a pool, and a `dice-pool` check's **`keep: "all"`** keeps every die. A kept roll's **`.again`** counts the dice
   `again` added (the splits). The action economy may be a pool instead of slots: **`pool: { property, clears }`**, the
   pool and the event that empties it. An action's cost **`pay: { <pool>: { atLeast: <formula> } }`** spends one die
   showing at least that, and the player picks which. `set <pool> []` empties it, as a Scram does; it is not a cost paid
   by hand.
2. **A number asked for.** `ask` with **`min` and `max`** asks for a whole number in that range, such as how many Rods
   to pull.
3. **An action for each row.** An action's **`each: { in, as }`** offers it once for each row of a `table` Property the
   Entity has, binding the row as a local (`weapon.charge`). Its `limit` counts per row, so "twice per weapon" is
   `limit: { count: 2, per: turn }`.
4. **Places on the map are functions our code supplies** (ADR 0014, point 11): **`distance(a, b)`**, **`arc(a, b)`**
   (`'front'` or `'rear'`: b as seen from a's facing), **`sees(a, b)`** and **`terrain(a, '<map Property>')`**. An action
   whose `when` reads `target` is offered at each Entity for which it is true.
5. **Movement `hex-facing`.** Entities face a hexside. The `move` step asks for a hex within `distance` (map enter costs
   and blocking, enemies block, friends don't, never ending on an occupied hex) and then a facing. A map Property's
   **`effect`** in the GameSet's map rules says what it does: `enter-cost` (with `cost`), `blocks-entry`, `blocks-edge`
   (its value stops `move`, `sight` or both) or `stops-sight`. Any other is only read by `terrain()`.
6. **Leaving play.** An Entity table's **`removedWhen`** formula takes an Entity out of play when it is true, such as a
   wrecked Frame. The battle is over when fewer than two Sides have Entities in play.
7. **Turn events.** `end-of-turn`, `start-of-round` and `end-of-round` join `start-of-turn` as events the turn order
   fires. `alternate-entities` reads **`firstSide: { lowest: <Property> }`** in the action economy: the Side whose
   Entities have the lowest total goes first each round, and ties are rolled off.
8. **The engine runs only what it has built** (alternate-entities, dice pools, the eight steps but `apply feature`, `pick`
   bands). A GameSet that uses anything else is refused at load with "not supported yet", so a GameSet never half-works.
   It loads a version with the importer's own checker, imported and not ported. Handlers fire in GameSet order, then the
   holder's conditions'. Every request is a pure function of the state, the answers and an injected RNG, and a request
   that must ask a question returns it with the state unchanged; it is replayed with the answer and the same draws.
9. **Fissionbreak's numbers are in `data/fissionbreak.json`.** Its shared definitions point at it, its draft
   (`tools/importer/drafts/fissionbreak.json`) holds the rules, and the app's tests compare what the draft writes itself
   (dice, splits, bands, Difficult's cost). A Meltdown's blast leaves out the Frame itself, Lock can't be taken twice
   before an attack, Brace lasts until the Frame's next activation starts, and cover and sight read the map Properties
   `cover`, `blocks-sight` and `blocks` as on Emberreach maps. These read the rules as written; none changes them.

**Why:**
- ADR 0014 bets that a game can be only tables. Fissionbreak spends dice by their face, which slots can't express, and
  aims by arc and range, which the format left to `spatial`. Each addition is generic: a pool fits any dice-spending
  game, and the map functions are the "stays in code" of point 11.
- A GameSet that half-runs would mislead playtests, so the engine refuses what it can't run.
- Measured (VTTER-133, ADR 0014): a whole Fire takes about 25 µs and a pull of 5 Rods about 10 µs, so table rules
  are nowhere near the network's cost.

**Found:** run from the rules as written, the engine reproduces §10's rolling, Break-check and hitting numbers, but
not all of its battle tables: the Neutron lamp's Flux makes 8 Isotope beat 3 Monolith 98% of the time (§10: 48%), and
overpulling by 2 or 3 beats overpulling by 1, 56% and 53% (§10: 43%, so it loses). §10's battle policy was never recorded. The gap is kept,
not fixed: an open question in [Fissionbreak](../../rules/fissionbreak.md#open-questions).

**Affects:** docs/object-model/ (rule-format.md, schema.md, formulas.md, README.md), docs/adr/0014, rules/fissionbreak.md
(open question only), data/fissionbreak.json (new), data/gamesets/fissionbreak/ (versions/0.1.0.json, loops.json),
data/gamesets/versions.lock.json, tools/importer (src/rules/check.ts, formula.ts, records.ts, src/gameset/schema.ts,
resolve.ts, drafts/, labels/shared/fissionbreak.json, data-sources.json, tests), app/src/engine/gameset/ (new),
app/src/slice/ (new), app routes, CLAUDE.md, .github/workflows/app.yml.
