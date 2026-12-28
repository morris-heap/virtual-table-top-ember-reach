### 2026-12-28 — Combat runs itself (VTTER-360)

**In short:** Rounds and fights end by themselves, the GM can end a fight at any moment, a hand is drawn by its player or for them, and
players see the GM's open cards.

**Decision:** Product rules for the companion app.

1. **Everyone sees every card in a foe group's hand,** in the turn bar, in Others and on the Table tab. **A card up a sleeve is still its holder's
   alone:** a player gets a count, and it is never in the bar. Players may work out which card went up a sleeve from the one that left the hand.
   A foe's Joker shows like any other card. Foe groups still can't pass cards to each other.
2. **A round ends by itself** once its last card is spent, however that came about, and the next one starts for everyone. It never does while the
   fight waits for a roll, an answer or a bonus action.
3. **It also waits when a foe could pay for one more turn.** The GM pays, or passes, which starts the next round.
4. **A fight ends by itself** once one Side has nobody left in it. While an enemy and a character are both in it, it never does. The table reads
   how it ended, and the GM can start another straight away. Undo takes back a last defeat, and the end it brought.
5. **End combat is on the GM's stage** while a fight is on, whichever panel is open. It asks once, then ends the fight whatever it is waiting for.
   Values stay as they are. A player has no such button, and the API refuses one who asks.
6. **Each player chooses, on the Dice tab,** how their hand is drawn: *I roll for it* (how it starts) or *Draw it for me*. It is a choice of
   its own, apart from the one for checks ([a check called](2026-12-27-call-a-check.md)), and is kept with their place in the Game. The Test and what it gives are the same.
7. **Who throws their own dice** for checks throws them for their hand too. The GM can still draw for a player who hasn't.
8. **Foes' hands are always drawn by themselves.** No hand is drawn twice in a round.
9. **All of it is the GameSet's.** `openSides` and `passSides` say whose hands are open and who may pass, and `byItself` in `combat.json` what
   runs by itself. A GameSet that says nothing keeps hands closed, ends rounds and fights by hand and draws by hand.

**Why:** Cameron asked for it: "Players should be able to see the GM's hand in the tracker unless its a card up the sleeve. The GM shouldn't have
to manually end the round. The combat lasts until there are no enemy combatants." And: "let the GM have the ability to end combat whenever. Also make
drawing for initiative something that can either be automatic or the players can roll."

**Affects:** `app/src/engine/gameset/` (`cards.ts`, `fight.ts`), `api/src/fight.ts`, `handler.ts`, `live.ts` and `live-store.ts` (`autoDraw`, `ended`),
`app/src/GamePage.tsx`, `TableDice.tsx`, `Hand.tsx`, `FightTracker.tsx`, `StageDice.tsx`, the importer's checks, `data/gamesets/emberreach/` (`turns.json`,
`combat.json`, GameSet 0.35.42), [ADR 0020](../adr/0020-fights-on-the-live-table.md). It puts [open hands](2026-12-28-foes-open-hands.md) (core rules v0.45) on screen, and amends [the turn bar](2026-12-23-turn-bar.md) and
[everyone's cards](2026-12-23-everyones-cards.md). When a card may go up a sleeve is VTTER-265.
