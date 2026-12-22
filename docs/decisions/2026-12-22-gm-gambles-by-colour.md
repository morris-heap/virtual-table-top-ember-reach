### 2026-12-22 — The GM gambles a chip by its colour (VTTER-280)

**In short:** Core rules **v0.34**. The GM pays a chip's worth in Dread and names its colour: white (1) explodes the dice, red (2) makes a hit a critical, and blue (3) is spent to turn a foe's miss into a hit. A missed white or red goes to the targeted hero, in that colour.

**Decision:** Core rules **v0.34**, GM guide **v0.11**. This replaces point 5's gamble in
[chips are Heat](2026-12-14-chips-are-heat.md), which never said which chip was gambled.

1. **The colours do what a player's bet does on an attack** (§6.7):
   - **White, 1 Dread:** the hit's damage dice explode.
   - **Red, 2 Dread:** a hit becomes a critical (double damage), and a critical deals triple. A Glancing hit stays half.
   - **Blue, 3 Dread:** spent, not gambled, after a foe misses. The miss becomes a hit. Nobody wins the chip.
2. **One white or red chip an attack,** named before the roll. Blue comes after it, so it can follow either.
3. **Where a white or red chip goes:** kept, with its Dread, on a Strong success or natural 20; back to the bag on any
   other hit; and on a miss the targeted hero wins **that chip**, then a teammate below the cap, then the bag.
4. **The pot stays a number.** The GM isn't limited to the colours the players lost.
5. **In the app** the GameSet's `tokens.json` lists the colours (`gamble.colours`), and a gamble costs the colour's
   `worth`. Fights run Emberreach's version **0.33.1**, a patch: it adds the red gamble and the blue question.

**Why:** "The targeted hero wins the chip" needs a colour, since a red chip is worth twice a white one. One table for
players and GM is easier to learn. The combat simulator, over 2,000 fights with the Pocketwarden and four level 1 heroes:

| The GM can use | Party Grit lost | Wounds a fight | Downs a fight |
|---|---:|---:|---:|
| White only (before) | 68% | 1.5 | 0.14 |
| White and red | 70% | 1.6 | 0.15 |
| All three | 69% | 1.6 | 0.15 |

It stays close because Dread is limited: 2 spent on red can't pocket a hero. The spike is real, though. Red takes the
Pocketwarden's average hit from 11 to 22, and the frailest pre-made hero has 10 Grit.

**Affects:** rules/core-rules.md (§6.5, §6.8), rules/gm-guide.md, playtest/v0.32, README.md, data/gamesets/emberreach
(tokens.json, combat.json, versions/0.33.1.json), tools/importer (the tokens check, drafts/emberreach.json),
tools/combat-sim, api/src/tokens.ts, app/ (the GM's stack).
