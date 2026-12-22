### 2026-12-15 — Players roll checks blind: no DC, only their total (VTTER-228)

**In short:** Rules unchanged. The GM calls for a check; the player is only asked to roll ("Roll Insight"), with no DC, difficulty or purpose. After rolling a player sees their total (and a natural 20 or 1, and their own chip changes), never the degree; the GM sees DC, totals and degree and narrates. All kinds: single, group, help, contest. The API never sends a DC or degree to a player.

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
