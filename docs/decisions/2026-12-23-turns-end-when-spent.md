### 2026-12-23 — A turn ends when it is spent, and the decluttered turn screen (VTTER-310, VTTER-311, VTTER-307)

**In short:** In the app a turn ends by itself once nothing it has can still be used. There is no End turn button. On your turn the
screen is the map and one strip: tap someone for what you can do to them, yourself for the rest, a hex to move there. No rule of
Emberreach changes, so the rules files keep their versions.

**Decision:** Cameron asked for turns that end once their actions are spent, with no End turn button, and for options on whoever you
target. Cameron approved the design on 2026-12-23. Points 3 to 6 are choices made in building it.

1. **What a turn spends is the GameSet's:** `turns` in `combat.json` lists it for each kind of fighter (for an Emberreach character: Action, Fast
   action, Move). A GameSet that has none keeps turns that are ended by hand.
2. **To stop early, skip what is left**, one thing at a time. Its player and the GM may.
3. **What nothing can use counts as spent**, such as a Move while held fast. A turn that starts with nothing usable waits to be
   passed, so nobody misses it.
4. **Things done at any time never keep a turn open or end it**, but for those the GameSet names in `waitFor` (Twinned and Ricochet),
   which only count on that turn.
5. **A player's token move in a fight is their Move** (`move`): the API does both together or neither, and refuses it with no Move left.
   The GM moves any token freely, and nothing is spent.
6. **A foe's turn spends only its Action.** The GM moves foes freely, so waiting for a foe's Move would stop every foe's turn.
   *Amended 2026-12-27 ([VTTER-354](2026-12-27-what-an-action-can-do.md)):* the GM sees a foe's Action, Fast action and Move, and moving its
   token uses its Move. The turn still ends with its Action, and the GM is never refused.
7. **The page works nothing out.** What each option costs, whom it reaches and what is left come from the API's view, for whoever may take
   the turn and nobody else.
8. **During a turn your cards and tokens are put away**, one press from the strip. The GM style is in the Table panel, not the top row.
   *Amended 2026-12-29 ([VTTER-374](2026-12-29-one-turn-bar.md)):* they stay in view, in the same bar as the turn, which has an End turn button.

**Why:**
- With every action listed at once, a player couldn't see what their move was.
- A turn that ends by itself could cut off something still wanted, so only what can't be used is taken as spent.

**Affects:** `data/gamesets/emberreach/combat.json` and version 0.35.19, `tools/importer/src/gameset/combat.ts`,
`app/src/engine/gameset/fight.ts`, `app/src/engine/turnOptions.ts`, `app/src/TurnStrip.tsx`, `TableScreen.tsx`, `GamePage.tsx` and
`maps/`, `api/src/fight.ts` and `handler.ts`, `data/CLAUDE.md`, [ADR 0020](../adr/0020-fights-on-the-live-table.md).
