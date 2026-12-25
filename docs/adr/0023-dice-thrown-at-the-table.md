# ADR 0023: Dice thrown at the table

- **Status:** Accepted (2026-12-22)
- **Jira:** VTTER-266, VTTER-301. Builds on [ADR 0007](0007-3d-dice-tray.md) (the tray), [ADR 0017](0017-live-shared-table.md) (the
  live table) and [ADR 0020](0020-fights-on-the-live-table.md) (fights).

## Context

Members want to throw dice at the table with their own hand, freely and for their rolls in a fight. The tray does this by reading
what the resting dice show. A Game can't: its results come from the API, so that every screen shows the same and nobody can choose
one. The result is therefore known only after the dice have left the hand, a network round trip later.

## Decision

- **The dice leave the hand at once, and learn their faces in the air.** `dice/stageScene.ts` lets the pointer carry the dice, as the
  tray does. On release it simulates the throw with `landDice`'s `launch` and plays it from the first step while the rest is still
  being worked out. When the API answers, each die is turned by `faceTurn`, a symmetry of its solid, so only its numbers change, and it is
  tumbling at the time. If the answer is late the dice slow down, and never get past 60% of the way without it.
- **From the tray, the pointer comes first** (VTTER-345). Free dice wait in a tray on the page, so the canvas doesn't have the pointer when they are
  grabbed. The page passes it on as a `Grip`, and the scene follows that pointer until it lets go. If it lets go before the scene has loaded, the dice are tossed.
- **Dice the hand didn't hold drop in after**, such as one that is rolled again. `landDice`'s `on` is the dice already lying there.
- **A refused throw** puts the dice back in the hand. A throw that met someone else's change is sent again by itself
  (`useLiveTable.ts`), since it names no value that could be out of date.
- **One world covers the stage.** The dice, the floor and the walls are bodies in one physics world in the stage's own size
  (`dice/physics.ts`), with the floor and walls apart from the dice. 3D tokens the dice can knock over (VTTER-268) are more
  bodies in it, as `on` already is. Tokens would have to be simulated the same on every screen, or not matter to play.
- **A free throw is a live change,** `dice: { throw: { d6: 2 } }`, which says which dice and never what they show. The live item
  keeps the newest five (`throws`), so every page has time to play them, and the table log keeps the rest.
- **A fight waits for the hand.** `act`, `begin` and `roll` may say `byHand`. The table engine then stops before each of that
  person's rolls, as it stops for a question, and `throw` goes on. Which dice go together is found by running the rest of the request
  on three made-up sets of rolls: the dice all three throw next don't depend on how any fall. A wrong guess costs one more throw, never a
  wrong result. Rolls already made are kept with the request, so they can't change and are shown at once.

## Consequences

- The tray on the Test roller is unchanged, and still reads its result from the dice.
- What is on the stage can't be touched while dice are in the hand, which for free dice is only while you carry them, and nothing about it changes.
- A fight waits on a person for longer. The GM can throw for them.
