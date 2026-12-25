### 2026-12-25 — Ten rule gaps closed (VTTER-314)

**In short:** Core rules **v0.42** and Spark Catalogue **v0.8**. The [end-to-end read](../reviews/2026-12-25-rules-coherence.md) found ten places
where the rules contradicted themselves or said nothing.

**Decision:** Approved by Cameron on 2026-12-25.

1. **A caster gains a talent and a spell at every level** (§9), as §4 already said. Everyone else gains a talent.
2. **A Down hero makes one death roll a round** (§6.6), however many cards they hold.
3. **When a foe must make a Test, a player rolls it** (§2.5): d20 + the foe's Attribute. In the Dice-rolling style the GM rolls it. A foe breaks a
   *Binding Glyph* with a **Might** Test, DC 12.
4. **Hide is a Stealth Test vs 10 + the highest Wits among the foes** (§6.2). When a foe spends its Action searching, roll again.
5. **A natural 20 on a damaging spell doubles its damage** (§5.1). A Strong success on a spell adds no die.
6. **In a Clash, a villain Stokes on a Strong success** (§6.13): the hero misses the dodge by 6 or more.
7. **A Forced pace leaves a Peril on every Test** until a long rest (§8.5).
8. ***Erasure* (Null):** you make the Spark Test, vs the creature's Defense. A hit takes it; a miss throws it a zone away, Prone.
9. ***Pour* (Soup) is −2 Defense, and *Rend* (Gnaw) is −1 Defense.** Foes have no Dodge.
10. **One name for one thing.** Overdrive's *Second Wind* is *Push On* and its *Momentum* is *Follow Through*. Null's *Blink* is *Safekeeping*. Rebirth's
    *Rekindle* is *Pass the Flame* and its *Flare* is *Flashover*. The Backlash *Flare* is *Burst*.

**Settled while writing it up** (small, by Claude, to change if they play badly):
- Anything that turns a spell's roll into a Triumph doubles it as a natural 20 does: a red chip bet on a Strong success, or *Legend's moment*.
- A Success at a cost still hides you, and the GM adds a Complication, as on any Test (§2.1).
- A foe breaks a Grab with Might or Grace, whichever is higher, close to what a hero does.

**Why:**
- **Death rolls:** at Spirit +1 a roll fails 40% of the time, so three failures take about 7.5 rolls. That was about 4 rounds with a good
  hand, and is now about 7.5. Lucky draws no longer kill a hero faster. The simulator already played it this way.
- **Hide:** Stealth +4 against a Grubbin (DC 11) succeeds 70% of the time, and 15% more at a cost. The app hid you with no roll.
- **Spells:** *Ember Bolt* gains about 0.3 damage a cast (5% of 5.5).
- ***Binding Glyph*:** a Grubbin (Might 0) breaks it 45% of the time each turn.
- ***Pour* and *Rend*:** your chance to hit goes up 10 and 5 points.
- **Clash:** a villain Stokes this way 5 points less often, and there is one Strong success to remember.

**Affects:** `rules/core-rules.md`, `rules/sparks.md`, `README.md`, `playtest/v0.32/`, `data/creation.json`, `data/pregens.json`,
`data/gamesets/emberreach/` (`sparks.json`, `combat.json`, `migrations.json`, version 0.35.30), `tools/importer/` (draft, coverage, labels),
`tools/combat-sim/src/rules.ts` and the tests beside them. Saved characters need no change, except *Binding Glyph*'s text, which is translated on read.
