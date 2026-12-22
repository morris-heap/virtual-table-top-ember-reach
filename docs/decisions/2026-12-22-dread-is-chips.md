### 2026-12-22 — Dread is real chips everyone can see, and the crew can go all in together (VTTER-281)

**In short:** Core rules **v0.35**. The GM holds chips from the players' bag, in plain sight. One chip pays for one thing, by its colour. Once per adventure the whole crew can go all in on one attack.

**Decision:** Core rules **v0.35**, GM guide **v0.12**. It replaces, in part: the pot in
[chips are Heat](2026-12-14-chips-are-heat.md) (point 5: a number that starts each session at the number of players, and
loot of the lost chips only), point 4 of [chips in the app](2026-12-19-chips-in-the-app.md) (loot goes back to who lost
it), and point 4 of [the GM gambles by colour](2026-12-22-gm-gambles-by-colour.md) (the pot stays a number).

1. **Dread is chips, never a number.** When an adventure starts, the GM draws **half as many chips as there are players,
   rounded up**, at random from the bag. They carry over between sessions with no new draw, and go back to the bag when
   the adventure ends. Dread has no cap.
2. **Everyone sees the GM's chips.** Only the GM may change them.
3. **One chip pays for one thing, by colour.** What cost 1 Dread takes a white chip, 2 a red, 3 a blue. A higher colour
   can pay for a lower one, with no change. **Two chips never add up.** The app pays with the cheapest chip that covers it.
4. **A gamble uses that very chip.** The colours do what they did, and the chip is kept, returned or won as before.
5. **Automatic chips:** 1 Dread gained is a white chip, 2 a red. A chip lost on a bet or an all in goes to the GM as it is.
   If the bag has none of a colour, take the nearest it has.
6. **Awards.** When the GM finds a moment worth it, a player or the GM draws one random chip. Players still draw 3 chips
   each session, up to their cap.
7. **Crew all in.** Once per adventure, every player pushes in **every chip, at least 3 each**, on **one attack by one of
   them**. A character who is Down counts too. On a hit, each chip adds an exploding damage die, never doubled. On a miss,
   the GM takes every chip. A foe's ability can't cancel it. It is never a combo, and Mythic chips are never part of it.
   This settles the open question *All in on a combo*. In the app the **GM** sets it off once the table agrees, and
   picks the attacker.
8. **Loot is every chip the GM holds,** shared out up to each character's cap, the most valuable first. The rest go to
   the bag.
9. **In the app** a GameSet's pot may be tokens, a number or absent, with no code change (`potRules`, `award` and
   `crewAllIn` in `tokens.json`). A Game saved with a number reads it as chips, highest colour first within the bag (5 is a
   blue and a red), and counts as already drawn. Fights run Emberreach's edition **0.35.0**.

**Why:** a number hides what the GM can do, and turns coloured chips back into points. Chips on the table let players see
a blue coming and decide around it. The combat simulator, over 2,000 fights with the Pocketwarden and four level 1
characters (seed 1, all three gambles, [report](../../tools/combat-sim/results/2026-12-22-v0.35-dread-chips.md)):

| Rules | Party Grit lost | Wounds a fight | Downs a fight |
|---|---:|---:|---:|
| v0.34: Dread is a number, starting at 4 | 69% | 1.6 | 0.15 |
| v0.35: 2 random chips | 57% | 1.2 | 0.07 |
| and the GM awards themselves 1 | 61% | 1.3 | 0.09 |
| and the GM awards themselves 2 | 70% | 1.5 | 0.11 |
| 2 chips, crew all in as early as possible | 57% | 1.3 | 0.14 |
| and the GM awards themselves 2 | 73% | 1.7 | 0.18 |

The draw alone makes a boss easier, and two awards to the GM bring it back. The crew all in shortens the fight (1.4
rounds, not 1.6) and doubles the Downs, because it spends everyone's chips and arms the GM when it misses.

**Affects:** rules/core-rules.md (§1, §2.1, §5.4, §6.7, §6.8, §6.13, open questions), rules/gm-guide.md, playtest/v0.32,
README.md, data/bestiary.json, data/adventures/pocketwarden.json, data/foe-renames.json, data/core.json and data/game.json
(the old numbers removed), data/gamesets/emberreach (character, tokens, turns, combat, roller, migrations,
versions/0.35.0.json), tools/importer (checks for tokens, combat and cards, `lowest()`, the draft), tools/combat-sim, api/ (tokens, live
table, fights), app/ (table engine, the GM's chips, Test roller, Emberreach slice), docs/adr/0017 and 0020.
