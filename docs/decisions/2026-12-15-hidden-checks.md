### 2026-12-15 — Players roll checks blind: no DC, only their total (VTTER-228)

**In short:** Rules unchanged. The GM calls for a check; the player is only asked to roll ("Roll Insight"), with no DC, difficulty or purpose. After rolling a player sees their total (and a natural 20 or 1, and their own chip changes), never the degree; the GM sees DC, totals and degree and narrates. All kinds: single, group, help, contest. The API never sends a DC or degree to a player.

**Amended 2026-12-24** ([roll results](2026-12-24-roll-results.md), VTTER-333): players now read the degree of every check that the GM didn't
make secret, and see its DC when the Game's *Show DCs to players* setting is on. Points 1, 2, 5 and 6 hold only as that entry says.
A fight's rolls are cards in the log too.

**Decision:** Product rules for the companion app. No change to the d20 rules, so the core rules stay at **v0.32**.

1. **The GM calls for a check; the player is only asked to roll.** The prompt names what to roll, for example
   "Roll Insight (Wits + Insight)", and nothing else: no DC, no difficulty name (Easy … Legendary) and no hint of what the
   check is for.
2. **After rolling, a player sees their total, not the degree of result.** They also see a natural 20 or natural 1 on the
   die, and anything that changes their own chips (a white chip for a Strong success, a bet won, let ride or lost). The
   GM sees the DC, every total and the degree, and narrates the outcome.
3. **It applies to every kind of check** (core rules §2.3–2.5): a single check, a group check (the GM sees whether at least
   half succeeded), help (the helper is asked to roll or to give their Plunder), and a contest (the 10 + Attribute DC stays
   hidden).
4. **Players can still gamble blind.** Before rolling, a player may bet a chip or Flare 1 for a Plunder without knowing the
   DC (§6.7).
5. **The API never sends a DC or a degree to a player.** The result is worked out in the API or on the GM's client, never on
   the player's, and every player response is built field by field. Checks written into an adventure are GM-only data
   ([player view of an adventure](https://morris-heap.atlassian.net/browse/VTTER-221)).
6. **The table log follows the same rule:** a player's view of a roll card shows the total; the GM's shows the degree.

**Why:**
- The GM's description, not a number, should tell the table how it went. Hiding the DC keeps the fiction in front and
  stops players treating every scene as a sum.
- Some degrees show through anyway (a chip for a Strong success, a natural 20 or 1, a bet's payoff). That is accepted: it is
  the dice speaking, and it rewards the gamble.
- Filtering in the API is the project's rule for anything a player mustn't see (as with GM-only map objects): a DC sent
  to the browser and hidden by the page can be read by anyone who opens the network tab.

**Affects:** api/ (check resolution, player responses, the table log), app/ (check prompts, roll cards, the play screen),
VTTER-228, VTTER-88, VTTER-233. No rules text and no game numbers.

**Built 2026-12-23 (VTTER-228), details:**
- **The rules are the GameSet's:** the `table` part of `data/gamesets/<id>/roller.json`, read by the shared roller reader, not
  rows of the table engine. Checks happen outside a fight, where the table engine doesn't run. The API works out the result.
- **Who rolls** is every character at the table until the GM unticks some. A check written in the current scene is one click. The GM
  can also type a DC that has no name, such as 14.
- **One stake a roll:** a bet, or a Flare for a Plunder. A blue chip is offered before the roll and spent only if it changes the result.
- **Success at a cost:** the GM picks a Complication or a white Dread chip. A Fumble gives the GM a white chip by itself. Dread is open to
  everyone, so a chip that lands there can be noticed. That is accepted, as with a Strong success's chip.
- **Roll cards:** checks, rolls from the sheet and free throws are cards in the table log. A fight's rolls stay lines of text.
- The newest five finished checks stay on the GM's panel, and at most ten can wait for a roll. Ending the adventure drops them all.
- **Between sessions** (VTTER-230) nobody calls or rolls a check. One still waiting is asked again when the session resumes.
