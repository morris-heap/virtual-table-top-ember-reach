### 2026-12-06 — Where a hero's live state lives during a Game (VTTER-158)

**In short:** Current Grit, Ember, Wounds, conditions, Down and the Supply die are the Game's table state, keyed by hero and never stored on the hero record. They start from the sheet at maximum. The owner and GM set values directly, the engine changes them through rules, and nobody else can. A hero in two Games has two states, and a swapped-out hero keeps its own. When the GM ends the adventure, the API writes Wounds, Supply, a spent Oath and death back as changes; Grit and Ember go back to maximum.

**Decision:** Product rules for the companion app. No change to the d20 rules, so the core rules stay at **v0.6**.
Nothing is built yet: this unblocks VTTER-87's shared state, VTTER-36, VTTER-89 and VTTER-157.

1. **A hero's live state is table state on the Game, never on the hero record.** Its Properties are the ones the
   GameSet marks `live: true` ([schema](../object-model/schema.md)). For Emberreach these are current Grit, current
   Ember, Wounds and their Attributes, death rolls, Down and stable, conditions, the Supply die, the held mineral and
   whether the Oath is spent. Emberreach's shared definitions don't define Wounds, death rolls, Down or conditions yet
   (`labels/shared/emberreach.json`), so each one is marked `live` when it is added. The state is stored with the Game's live state, in the Game owner's partition, and keyed
   by the hero's id. It is never stored on the hero item or on the member pointer. VTTER-87 chooses the item layout and
   how updates reach players.
2. **It starts from the sheet.** When a hero first enters a Game's adventure, the Game copies the sheet: Grit and
   Ember at their maximums, the sheet's Wounds and Supply die, no death rolls and no conditions. Everything that isn't
   live (level, Attributes, talents, maximums, silver, gear, notes) is still read from the live sheet, as before
   ([2026-11-23](2026-11-23-hero-in-a-game.md)). When the owner edits the sheet mid-Game, a new maximum applies at once
   and current values above it drop to it. Edits to the live fields on the sheet don't reach the Game.
3. **Who may change it:**
   - **The hero's owner and the Game's GM** may set a value directly, as a player can on paper. Each direct change goes
     in the roll log, and everyone at the table can see it. *Amended 2026-12-29 ([VTTER-374](2026-12-29-one-turn-bar.md)):* 
     a GameSet may lock a value to the rules and the GM (`setBy`); Emberreach locks Grit, Ember, Wounds and chips.
   - **The engine** changes it when it resolves an action under the GameSet's rules. That action may be another
     player's (an ally's heal, an area spell, an attack), so a request names an action, never a value for someone else's hero.
   - **Nobody else.** A second player can't change your hero directly. Owning a Game (Host) grants nothing here
     without the GM role ([ADR 0014](../adr/0014-gamesets-and-property-tables.md), point 6). In a solo Game, the owner
     and the engine are the only writers.
4. **A hero in two Games has two separate states.** The hero is a reference, so each Game keeps its own state, and play
   in one never changes the other.
5. **Between sessions of the same Game, everything carries over.** A session is not a rules boundary. The resets the
   rules already name, such as Momentum emptying at the end of a scene and the Oath's Momentum once per session, are
   unchanged.
6. **Withdrawing or swapping a hero keeps its state.** The Game holds it, keyed by hero, until the adventure ends, so
   bringing the hero back resumes it. Swapping out and back in is not a free heal.
7. **The write-back at the end of the adventure.** When the GM ends the adventure (or the player does in a solo Game),
   the API writes each hero's carry-over to its record and shows the owner what changed. There is no accept step. This
   is the only time anyone but the owner writes a hero record.
   - **Carries over:** Wounds gained and healed, steps of the Supply die, a spent Oath, and the hero's death.
   - **Doesn't carry over:** Grit and Ember go back to their maximums, and death rolls, Down and conditions clear.
     Everything else in the table state is dropped.
   - **It writes changes, not copies.** It applies the Wounds gained and removed and the Supply steps lost or bought
     to the record as it stands then, so a hero who also played in another Game keeps that Game's Wounds.
   - **Death needs a field** that the sheet and API don't have yet. That is a follow-up ticket. Until it exists, the
     write-back can't record a death. *(Added 2026-12-18: the field is `leftPlay`, [VTTER-159](2026-12-18-hero-left-play.md).)*
   - **Leaving or being removed** ends the adventure for that hero, and its write-back happens then. **Deleting a
     Game** without ending the adventure writes nothing back. A hero deleted mid-Game takes its state with it.
   - The write-back is safe to repeat: a second write for the same Game and hero changes nothing.

**API tests that will prove another player can't change your hero's state** (written with the routes, VTTER-87):

| # | Request | Expected |
|---|---|---|
| 1 | A member sets a value on another member's hero | 403, and the state and its change number are unchanged |
| 2 | Someone who isn't a member sets a value on any hero in the Game | 404, the same as for a Game that doesn't exist |
| 3 | A removed member, whose pointer is gone, sets a value on their own former hero | 404 |
| 4 | The Host of a Game with no GM sets a value on another player's hero | 403 |
| 5 | A request body carries an owner id, a `sub` or a GM flag | Ignored; the caller comes only from the token |
| 6 | A member asks the engine to apply a raw value, such as "deal 5 to hero X", outside a rule | Refused (400): an action names a rule, not a result |
| 7 | The owner sets their own value, and the GM sets any hero's | 200, with a roll log entry each time |
| 8 | The same hero is in Games A and B, and A's state changes | B's state and the hero record are unchanged |
| 9 | A change sent from an older change number | 409, and nothing is written |
| 10 | A player who isn't the GM ends the adventure | 403, and nothing is written back |
| 11 | The adventure is ended twice | The second write-back changes nothing |
| 12 | Any response from these routes | Carries player IDs only, never a `sub` |

**Why:**
- The hero record is owner-only to write ([2026-11-23](2026-11-23-hero-in-a-game.md)). During play the GM and the
  engine must change Grit and Wounds every round, so that state can't live on a record only the owner writes.
- The member pointer is one item per member, in that member's partition. One roll can change several heroes at once
  (an area attack, *Silver Song*), and the GM writes to all of them. One Game-owned state, numbered per change as
  [ADR 0014](../adr/0014-gamesets-and-property-tables.md) requires, lets that be one conditional write.
- The object model already says `live: true` is table state that belongs to the Game, never to the saved object. This
  decision applies that rule to the hero and decides what flows back.
- Writing changes rather than copies is what makes a hero in two Games safe. A copy would erase the Wounds from
  whichever adventure ended first.

**Affects:** docs/adr/0006-games.md (amended), docs/decisions.md. Later: api/ (live state routes and the write-back,
VTTER-87), app/ (Game page). No rules text and no `data/` changes.
