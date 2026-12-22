### 2026-12-14 — The Ember deck sets turns (VTTER-204)

**In short:** Core rules **v0.31**, GM guide v0.8. Replaces initiative. 52 cards + 2 Jokers; draw 1, a DC 12 Wits Test adds 1 and a Strong success 1 more (max 3). One card = one turn (Action, Fast action, Move) at its rank, interleaved, suit breaks ties. One sleeve slot; a sleeved card interrupts between actions if it outranks. Foe groups draw the same hand, a swarm 1 card; a Boss adds 1 per two heroes and has no limit. The GM rolls nothing in Storyteller style.

**Decision:** Core rules **v0.31**, GM guide **v0.8**. This replaces
[initiative and Boss turns](2026-12-08-initiative-and-boss-turns.md) (and with it v0.1 #6). The
[Fast action](2026-12-03-fast-action-and-talent-costs.md) stays: a card buys a whole turn.

1. **The Ember deck** (§6.1) is a standard 52-card deck plus 2 Jokers. Aces are high and Jokers are highest. Suit breaks
   ties *(draft order: Spades, Hearts, Diamonds, Clubs)*.
2. **Hands.** At the start of each round, everyone draws 1 card. Each hero then makes a Wits Test (DC 12): a success adds a
   card, and a Strong success adds another. That makes **3 at most**. A Success at a cost adds no card. Hands are face
   up to the party, and passing a card to a teammate is free. At the end of the round, unplayed cards are discarded
   unless sleeved. When the deck runs out, shuffle the discards to make a new deck.
3. **One card = one turn.** Each card is one turn of 1 Action, 1 Fast action and 1 Move, taken at that card's rank.
   Heroes and foes act interleaved, highest card first. Your Reaction is still once per round.
4. **Sleeves.** Everyone has one sleeve slot. A sleeved card carries over to later rounds and doesn't count toward the
   hand limit. It keeps its rank and wins ties.
   - You can play it to interrupt another turn if it outranks the card being played. You play it between actions,
     never mid-roll.
   - Foes can sleeve too. A foe's sleeved card shows face down on the GM's side and in the combat tracker.
5. **Jokers.** A hero's Joker gives a Plunder on the turn it buys. The GM's Joker lets the GM throw a Peril at a hero's
   Test.
6. **Foes** draw one hand per group of identical foes, with the same Wits Test as heroes. Only a Minion swarm is fixed
   at 1 card.
   - **A Boss** draws that hand plus **1 card per two heroes** (round up), and ignores the 3-card limit.
   - 3 Dread still gives a Boss one extra turn at the end of the round.
7. **Rolling a foe's hand.** In Storyteller style the GM rolls nothing: the app rolls a foe's hand Test automatically,
   and at a paper table any player rolls it.
8. **The Ace steal.** Once per scene, a foe that holds an Ace sleeved from the deal can steal a hero's success. Its
   result is provisional: a Success at a cost.
9. **Card-quality talents.** Talents change *which* cards you get, never how many. They come from one universal list,
   for example *Weather Eye*: draw 1 extra card, then discard 1.

**Why:** Cards make turn order a thing the table plays with (passing, sleeving, interrupting) instead of a number, and
they feed combos (see [face-card combos](2026-12-14-face-card-combos.md)). The math:

- A hero with Wits +2 makes the DC 12 Test 55% of the time and a Strong success 30%, so they average
  **1 + 0.55 + 0.30 = 1.85 cards**. With Wits 0 the average is 1.65.
- The Pocketwarden (Wits +2) against 4 heroes averages 1.85 + 2 = **3.85 turns a round**, up from 2. With two
  attacks a turn, that is about 7.7 attacks a round. This is checked in VTTER-202; the boss currently loses 95% of
  the time.

**Affects:** rules/core-rules.md (§1, §2.5, §3.1, §6.1, §6.2, §6.8, §6.10, §6.13), rules/gm-guide.md (§1, §2, §2.1, the
Pocketwarden), docs/decisions.md, README.md and CLAUDE.md pillars, sheets/character-sheet.md. Still to follow: data/,
app/, playtest/, tools/combat-sim (VTTER-202), VTTER-184, VTTER-180, VTTER-36, VTTER-135.
