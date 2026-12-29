### 2026-12-29 — One bar for a turn, and chips the dice decide (VTTER-374)

**In short:** A player's turn, cards and chips are in one bar that is always there. A player can't give themselves chips or set their own
Grit, Ember or Wounds. Everything a chip can do is on the chip, and once spent it is spent.

**Decision:** Cameron asked for these after playing as a player, and for the last two parts of point 3 and the red button on
seeing the mock-up, all on 2026-12-29.

*Who changes what*

1. **The rules change a character's values, and the GM corrects them.** A player reads their Grit, Ember, Wounds and chips and can't set
   one, or draw a chip by hand: the API refuses. A roll that earns a chip gives it. Which values are locked is the GameSet's
   (`setBy` in `character.json`, `gmActions`); one that names none leaves them to the player as before.

*Chips*

2. **Tapping a chip lists what that chip can do**, under Spend and Gamble. What can't be done now is there with its reason. The words
   are the GameSet's.
3. **Chips are used from the chips,** never from the list of attacks. **There are no take-backs:** a chip put on a roll stays on it, and the
   bar says what is on the roll.
4. **The dice decide a gamble and an all in.** No player says how one came out, and the API refuses one who does. Outside a
   fight a gamble is picked as the check is rolled.
5. **All in** is one button that then asks who to attack, for your own chips or the crew's. For the crew's, every other player is
   asked first (`agree` in `combat.json`). Nothing is taken until all agree, and one *no* drops it.

*The screen*

6. **One bar** holds the turn, the cards and the chips, on a computer and a phone. Nothing in it is put away during a turn, and chips
   are drawn once. Heat and Dread are at the top of the stage, once. On a phone the portraits give up their row during your
   own turn; the People button on the stage still opens them.
7. **A red End turn button** is in the turn bar, for the player whose turn it is and the GM. It ends the turn at once. A turn still ends by itself
   when it is spent.
8. **The grid is drawn over walls and doors**, with tokens on top.

**What stays elsewhere:** Ignited Feats, which cost an Action as well as chips, are with the actions. A red or blue that changes a
roll already made is offered as that roll lands.

**Why:** Buttons that hand out chips or say *it hit* make the rules optional, and a chip shown in three places can't be trusted in any.

**Replaces:** *No End turn button* and point 8 (cards put away) of [turns end when spent](2026-12-23-turns-end-when-spent.md); the owner setting live values in
[a hero's live state](2026-12-06-hero-live-state.md) and [what only a Game changes](2026-12-28-the-game-keeps-grit.md); results marked by hand in
[chips in the app](2026-12-19-chips-in-the-app.md); *under walls and doors* in point 5 of [the grid button](2026-12-26-grid-button.md); the GM alone setting off the crew all in
([VTTER-281](2026-12-22-dread-is-chips.md)).

**Affects:** `data/gamesets/emberreach/` (version 0.35.50), `tools/importer/`, `api/src/tokens.ts`, `token-menu.ts`, `live.ts` and `fight.ts`, the table engine and the
table screen in `app/`, `tools/screens/`, [ADR 0017](../adr/0017-live-shared-table.md) and [ADR 0020](../adr/0020-fights-on-the-live-table.md).
