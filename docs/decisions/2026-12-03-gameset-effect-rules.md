### 2026-12-03 — GameSet effect rules: events, stacking, pausing and undo (VTTER-131)

**In short:** Eight basic actions; granting a feature is `apply feature`. Limits 200 steps, 100 dice. Our own formula parser, plus `ceil`. Every roll fires `rolled:<check>` before it is used, so a rule can change it. `changed` fires once per Entity and Property. Stacking is per Property; `set`, `add`, then limits. Pauses never time out; the GM or Host answers. With no GM, you undo only your own latest action, or else every other Side agrees. New Property types `boolean` and `reference`. No game's rules change.

**Decision:** Product design for GameSets. No game's rules change: Emberreach stays at **v0.5** and Fissionbreak at
**v0.1**. Nothing is built yet. This settles the [effects](../object-model/effects.md) draft and the
[rule format](../object-model/rule-format.md) before the GameSet schema (VTTER-132) is built.

1. **Eight basic actions, no more:** `set`, `add`, `roll`, `pick`, `apply`, `remove`, `move` and `ask`. **Granting a
   feature** is `apply` with `feature`, and `remove` with `feature` takes it away. A feature is a named bundle of
   `actions`, `modifiers` and `handlers` in a GameSet's `features` table. It lasts until something removes it. This
   closes the `grant` gap for class progression (VTTER-147).
2. **Limits:** an action may take at most **200 steps** and roll at most **100 dice**, counting every event it sets off
   and every die rolled again. An action that reaches a limit is undone in full and reported, never left half applied.
3. **Formulas use our own parser**, not CEL. Division by zero gives 0, and the log records a warning. `floor` and the
   new `ceil` are the only rounding. Once names resolve (VTTER-132), the GameSet check refuses a missing Property. At
   runtime, a declared Property that has no value yet reads as its `default`. `lookup(self, name)` reads the Property
   whose name a value holds, such as a Calling's casting Attribute.
4. **DiceCheck types:** `add-and-beat`, `result-bands`, `dice-pool`, `roll-under`, `custom` and `manual`. A `manual`
   result is entered by a person, and the log records who entered it. A roll kept with `as` gives `.total`, `.natural`
   (the kept main die) and `.margin` (the total minus `against`). A `dice-pool` may set `zero`, the dice it rolls when
   the pool has none. Blades in the Dark, for example, rolls 2d6 and keeps the lowest. `extra-dice` on a `dice-pool`
   adds to the number of dice in the pool. On any other type it adds the rolled value to the total.
5. **Events:** one list holds the map's triggers and frequencies (`data/map.json`) and each GameSet's own `events`.
   `changed:x` waits until the current effect finishes, then fires once for each Entity and Property. **Every roll fires
   `rolled:<check>`** after its dice settle and before its bands, damage or result are used. An off-turn action
   triggered by that event may add to the total or roll again. That is how a rule changes a roll that has already
   happened.
6. **Durations:** a condition ends at its `until` event, when its `for` time is up, or when something removes it. A
   condition or temporary effect applied by another one ends with it, unless its rule says otherwise. `once` ends that
   one modifier, not its whole condition.
7. **Stacking and order:** each Property names how its modifiers combine (`sum`, `max`, `top` or `each`), as map
   Properties do. On one Property, `set` applies first, then `add`, then `at-least` and `at-most`. Between two `set`
   modifiers, the one applied last wins. Extra dice on a typed
   damage roll take that roll's type unless they name their own. When several handlers fire together, the GameSet's
   order decides. Where it says nothing, the active Player's Entities go first, then the other Players' in seat order,
   and each Player orders their own.
8. **Waiting for a Player:** an `ask`, or a roll that belongs to a Player, pauses the action. The pause is saved in the
   Game and has no time limit. The GM may answer for a Player who is away, or the Host in a Game with no GM. The log
   records who answered.
9. **Log, undo and overrides:** every step is logged with its value before and after, and the formula terms behind each
   total. Undo replays the log back to before the action, so it also reverses everything the action set off. A GM may
   undo the latest action, one action at a time, and may override any result. The app warns and never blocks a GM.
   **In a Game with no GM,** a Player may undo their own latest action if nothing has happened since. Any other undo
   or override needs every other Side to agree. A solo Player has no other Side, so they decide alone.
10. **Property types:** add `boolean` and `reference` (a row id and the table it is in, such as a hero's weapon or the
    Entity that caused a condition). **`mesh` is not added.** It stays reserved for Materials' 3D look until something
    reads it.
11. **Words in the format:** an **action** is what a creature chooses to do and pays for. An **effect** is a named list
    of steps, started by an action, a handler, a condition or another effect. A **setup choice** (a kit's weapon, a
    background, a subclass) is data for character creation and level-up, not an action. A **game condition** is named in
    the rules, such as Prone or Down. A **temporary effect** is an unnamed timed bundle made by a talent or a spell, such
    as Battle Trance. A condition carries its own values (its source, its DC, its counters), handed in with `with`, and
    never writes them onto the creature. Its handlers change them with `target: "condition"` and read them as
    `condition.<name>`, as Down counts death-roll failures ([paper test C](../object-model/paper-tests.md)).
12. **A filtered choice:** `ask` from a table takes a `filter`, a formula each offered row must meet, reading the row as
    `row`. It is how creation and level-up limits are written, such as a move from another class's table at most one
    level below yours.

**Why:**
- These choices shape the stored log, the paused-step record and every rule written in the format, so changing them
  after VTTER-132 builds the schema would rewrite labels and live Games.
- `grant` stopped 27 of 250 rules and `interrupt` 18 in round 1 ([results](../object-model/rule-format-results.md)).
  `apply feature` and `rolled:` close the common cases without adding a basic action.
- CEL would have meant renaming every hyphenated name and replacing `has`, and the functions we need would still be
  our own ([formulas](../object-model/formulas.md)).
- The no-GM undo rule fixes a misclick without asking anyone, but one Side can't undo a result the others have already
  acted on.
- `changed` firing once per Entity and Property is what makes one attack cause one Break check
  ([paper test B](../object-model/paper-tests.md)).

**Affects:** docs/object-model/ (effects.md, rule-format.md, formulas.md, paper-tests.md with the new death rolls and
Last Stand trace, README.md, design-round2.md, rule-format-results.md), docs/adr/0015-rule-format-spike.md,
docs/decisions.md, and tools/importer/src/rules/check.ts (only what paper test C needs: `target: "condition"`, `until`
on `changed:` and `rolled:`, and an action's `when` read before its steps). The rest of the checker and the labels
change in a second PR on this ticket. No rules text and no `data/` changes.
