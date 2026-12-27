### 2026-12-27 — Everything an Action can do, and a foe's Fast action (VTTER-354)

**In short:** Core rules **v0.44** (§6.2), GM guide **v0.16** (§2). A foe has 1 Fast action a turn, for something quick and never an attack. In the
app, tapping Action, Fast action or Move opens a list of everything it can go on.

**Decision:** Cameron approved the rule (point 1) on 2026-12-27. Points 2 to 8 are how the app shows a turn. The ticket suggested most of them.

1. **A foe has 1 Fast action on each of its turns,** for something quick: open a door, drink a potion, or an ability that says it costs one. It
   is never an attack. A bonus attack isn't a turn, so it brings none. Encounter budgets don't change.
2. **What is left is what you tap.** Action, Fast action and Move each open their own list, with Skip at its bottom. The Options button is gone.
   Tapping a token still works as it did.
3. **The list has everything that costs it,** those that need a target included, under headings the GameSet names (`groups`). For
   Emberreach: attacks, spells, talents, Spark, other actions. Each line says what it does and what else it costs.
4. **What can't be done now is greyed with why,** in words the GameSet writes (`needs`). An action held back by anything else isn't listed, so
   a reason never tells of a hidden foe or of a foe's numbers. The list goes only to whoever may take the turn.
5. **Where the app only prints what an action does,** the line says your table applies it.
6. **The GM sees a foe's Action, Fast action and Move.** Players are never sent them. Its turn still ends when its Action is spent: the
   other two are `extra`, and never waited for.
7. **Moving a foe's token on its turn uses its Move.** That is a reminder, not a limit: the GM is never refused. The same holds for the GM's own
   character. Moving anyone else's token, or a foe's on another turn, spends nothing.
8. **No player's log tells of a foe's move,** because they may not be shown that token.

**Why:**
- Cameron asked to see everything an Action can be spent on in one place. It was split between the Options button and each token.
- With no attack on it, a foe's Fast action deals no damage: at level 1 a Standard foe still makes one attack of about 5 a turn, so the
  budgets in GM guide §4 hold.
- Reasons are told only if the GameSet wrote them, because an action's own test can name a foe's trait, its phase or its numbers.

**Affects:** `rules/core-rules.md`, `rules/gm-guide.md`, `rules/quickstart.md` (version), `playtest/v0.32/`, `README.md`,
`data/gamesets/emberreach/combat.json` and version 0.35.35, `tools/importer/src/gameset/combat.ts`, `app/src/engine/gameset/battle.ts` and
`fight.ts`, `app/src/engine/turnOptions.ts`, `app/src/TurnStrip.tsx`, `app/src/GamePage.tsx`, `api/src/fight.ts` and `handler.ts`,
[ADR 0020](../adr/0020-fights-on-the-live-table.md). It amends point 6 of [turns end when they are spent](2026-12-23-turns-end-when-spent.md).
