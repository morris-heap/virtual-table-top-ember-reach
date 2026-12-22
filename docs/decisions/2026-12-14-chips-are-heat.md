### 2026-12-14 — Chips are Heat, bets, Mythic chips and All in (VTTER-204)

**In short:** Personal chips, cap 5 + level, carry over; 3 draws from the bag a session. Bets by colour; let it ride (a won bet's chip returns to the bag unless Strong success or natural 20; a lost one becomes Dread). Dread gambles, 2 Mythic chips, and All in (at least 3 chips) replaces the Last Resort.

**Decision:** Core rules **v0.31**, GM guide **v0.8**, Spark Catalogue **v0.4**. This replaces v0.2 #3 (a Heat cap
of 6 that empties each scene, [entry](2026-11-21-v0-2-open-questions.md)) and the Clash Last Resort
([v0.28](2026-12-08-rules-v0-28.md)).

1. **Chips are Heat.** Each hero keeps their own chips, and they carry over between scenes and sessions.
   - You hold at most **5 + your level** chips (6 at level 1).
   - Stoking earns chips: Stoke 1 takes a white chip, and Stoke 2 a red. You Stoke from Strong successes, Triumphs,
     taking a Wound, and keeping your Oath.
   - Flaring spends them. Pay with chips worth at least the cost, and you get no change.
   - "Flare 3 Heat" in Clashes and Ignited Feats becomes "spend 3 chips".
2. **The chip bag** *(draft: 48 chips)* holds 25 white (worth 1 Heat), 15 red (2) and 8 blue (3). At the start of
   every session, each hero below the cap draws 3, stopping at the cap.
3. **Bets.** You can bet a chip on any roll, yours or a teammate's, in or out of combat. Its colour sets the payoff.
   - **On an attack:**
     - White makes the hit's damage dice explode.
     - Red turns a hit into a critical, and a critical into triple damage.
     - **Spending** (not betting) a blue chip turns a miss into a hit.
   - **On any other Test:**
     - White adds a Plunder.
     - Red turns a success into a Strong success, and a Strong success into a Triumph.
     - Blue turns a failure into a Success at a cost.
4. **Let it ride.** A won bet's chip goes back to the bag, unless the roll was a Strong success or a natural 20. Then
   you keep it. A lost bet's chip goes to the GM's pot as Dread equal to its worth.
5. **The GM's pot is Dread.**
   - The GM can gamble a Dread chip on a foe's attack, which makes its damage dice explode. On a foe's Strong success
     or natural 20, the GM keeps the chip. In Storyteller style a foe's Strong success is the hero missing the dodge by
     6 or more, the same mirroring as the Glancing hit ([two GM styles](2026-12-14-two-gm-styles.md)), so this works
     in both styles.
   - If the gambled attack hits without a Strong success or natural 20, the chip goes back to the bag.
   - If the attack misses, the targeted hero wins the chip. If they're at the cap, it goes to a teammate below the cap,
     and if the whole crew is capped, back to the bag.
   - Beating a villain wins the GM's pot: the chips lost into it come back as loot, shared out up to each hero's cap.
6. **Mythic chips.**
   - The GM awards one for a legendary moment, usually in roleplay. It is never in the bag.
   - Only **2** exist, so at most 2 heroes hold one at a time.
   - It sits outside the chip cap. When spent, it buys one line of the hero Mythic menu.
   - A used Mythic chip goes back to the GM to award again.
   - One **lost on a bet** goes to the GM's pot instead. The GM may spend it once on a villain, from the villain Mythic
     menu, and then it goes back to the GM to award.
7. **All in** replaces the Last Resort, for heroes and villains, inside a Clash or out.
   - Push in every chip you hold, **at least 3**, on one attack. Mythic chips are never part of an all in.
   - **On a hit:** +1 exploding damage die per chip, and a critical doesn't double it.
   - **On a miss:** every chip goes to the GM's pot as Dread.
   - Inside a Clash, the GM and the player agree before the roll whether a failed all in also takes the hero Down.
   - A villain's all in adds +1 exploding d6 per chip (in Storyteller style the targeted hero rolls them). If it
     misses, its chips go to the targeted hero, as with a lost Dread gamble. In a Clash, the GM and the dueling player
     agree before the roll whether a failed villain all in defeats the villain.
   - Clash personal Heat is now chips.

**Why:** Pirates at a card table: chips on the line, and dice that explode when someone goes big. Personal chips that
carry over make saving up for a boss fight a real strategy. Losing bets to the pot arms the villain, which keeps
betting in check.

Let it ride keeps chips scarce. A bet costs about **0.7 chips** on average. If every winning bet kept its chip, it
would cost about **0.45**: a bet on every swing would be worth it, and hero damage would roughly double.

**Affects:** rules/core-rules.md (§1, §2.1, §2.2, §6.6, §6.7, §6.8, §6.10, §6.11, §6.13, §8.3, §10.3), rules/sparks.md
(Ignited Feat, the All in example), rules/gm-guide.md (§1, Dread), sheets/character-sheet.md, README.md. Still to
follow: data/core.json, app/ (the Heat tracker), tools/combat-sim (VTTER-202), VTTER-185, VTTER-193, VTTER-89.
