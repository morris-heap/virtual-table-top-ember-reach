### 2026-12-23 — Everyone's cards and chips (VTTER-264)

**In short:** A member can show what everyone at the table holds: each character's hand, sleeve and chips, each foe group's hand and
sleeve, and the GM's pot. A sleeved card's face is sent to its holder alone.

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **Others** shows or hides the rows. It is each member's own choice, kept on their device. Until they choose, the rows show on a
   phone, where they are in a panel, and not on a computer, where they take room from the stage.
2. **Computer:** a column beside the stage, without your own, which is along the bottom. **Phone:** the top of the Table panel, with
   everyone. Tapping a turn in the turn bar opens it at that person's row.
3. **With Others off, a phone keeps its Table tab,** because the party, the adventure and the fight are there too. This differs
   from the ticket, which hid the tab (Cameron, 2026-12-23).
4. **A sleeved card's face goes only to its holder:** its player, or the GM for a hand no player owns. Teammates and the GM get a
   count. So nobody but its holder may play it, swap it or offer a combo with it, the GM for a player who is away included. The
   GM still plays that player's open hand.
5. **A refusal never tells.** Naming a card that isn't in someone's open hand gets the same answer, right or wrong.
6. **The GameSet says which rows and stacks there are.** With neither cards nor tokens there are no rows and no toggle. Outside a
   fight the rows show tokens only. They change nothing: a name opens that character's sheet.

**Why:**
- People plan with each other's cards, but most of the time they want the map.
- The API sent a player's sleeved card to the whole party and the GM, which spoiled the bluff at the table.

**Affects:** `app/src/engine/gameset/fight.ts`, `app/src/engine/others.ts`, `app/src/Others.tsx`, `app/src/useOthers.ts`,
`app/src/GamePage.tsx`, `app/src/TableScreen.tsx`, `app/src/TurnBar.tsx`, `app/src/FightTracker.tsx`,
[ADR 0020](../adr/0020-fights-on-the-live-table.md), VTTER-264. No rules text. *Since 2026-12-28 (VTTER-360)* foes' hands are face up ([decision](2026-12-28-combat-runs-itself.md)).
