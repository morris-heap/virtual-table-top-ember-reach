### 2026-12-18 — Every foe and NPC has six Attributes; Boss phases, rivals and swarms (VTTER-180)

**In short:** GM guide **v0.10**. Every foe and NPC has six Attributes within the 12-08 tier caps (`data/adventure.json` `foeAttributes`; saved ones without them use 0; the editor warns, never blocks). A Boss changes phase at half Grit, at once, no turn, no Grit unless its block says so, once unless listed. A rival is an Elite a level above the party (Boss for the finale) and escapes its first 0 Grit unless cornered, returning a tier step up. A swarm is one creature (1 card, one attack); an area hit (*Shatter*, *Volley*) drops every Minion in it, as already written.

**Decision:** GM guide **v0.10**. The core rules stay at **v0.32** (two *Open questions* are settled and removed).

1. **Every foe and NPC has the six Attributes** (Might, Grace, Wits, Lore, Spirit, Presence), within the tier caps
   locked on 2026-12-08 (highest Minion +1, Standard +2, Elite +3, Boss +4; lowest −1; NPCs as Standard). The values
   are in GM guide §3 and §5, `data/bestiary.json`, `data/npc-library.json` and `data/adventures/`. A foe or NPC
   saved without them uses 0. The caps are in `data/adventure.json` `foeAttributes`; the adventure editor warns
   above a cap and never blocks.
2. **Boss phases** (GM guide §2.3): at half Grit a Boss enters a new phase at once, without using a turn. It gains no
   Grit unless its block says so, and changes phase once unless its block lists more. Show the table something it can
   see coming in the new phase. The Boss turn rules (core rules §6.1, §6.8) are collected there unchanged.
3. **Rivals** (GM guide §2.3): an Ember-bearer built as an Elite one level above the party, and as a Boss for the
   finale, with a Spark, an Oath (often a Dark Oath) and a Flame of their own. The first time a rival drops to 0 Grit
   before the finale, they **escape** unless the heroes have cut off every exit, and they return a tier step closer
   to Boss. A hero with a Grudge can Clash them (§6.13).
4. **Swarms** (GM guide §2.3): 3–6 Minions are one creature: 1 card, one attack a round, one dodge per target. A hit
   drops 1 Minion and a Strong success 1 more (core rules §6.4). **An area attack** that hits a swarm (*Shatter*,
   *Volley*) drops **every Minion** caught in it, as the rules already read (each Minion has 1 Grit).

**Why:** §6.1 has a foe group draw its hand with a Wits Test, so every foe needs a Wits. A group's hand averages
1 + (13 + 2 × Wits) / 20 cards, and each card after the first is one bonus attack:

| Wits | −1 | 0 | +1 | +2 | +3 | +4 |
|---|---|---|---|---|---|---|
| Cards | 1.55 | 1.65 | 1.75 | 1.85 | 1.95 | 2.05 |
| Bonus attacks a round | 0.55 | 0.65 | 0.75 | 0.85 | 0.95 | 1.05 |

One step of Wits is 0.1 bonus attacks a round, so the Attributes give foes character without moving encounter
budgets. A swarm always draws 1 card, so its Wits never matters. The Pocketwarden's Wits (+2) was already in the
simulator, so his numbers don't move. The whole swarm on an area hit is what *Shatter* and *Volley* already do to
1-Grit Minions, and what the simulator and the Pocketwarden's balance assume; halving it was considered and dropped,
because it would nerf both. A rival who escapes keeps the recurring enemy §6.12 promises.

**Affects:** rules/gm-guide.md (§2, §2.1, §2.3, §3), rules/core-rules.md (§6.12, open questions), data/adventure.json,
data/core.json, data/bestiary.json, data/npc-library.json, data/adventures/pocketwarden.json, api/src/adventure.ts,
app/src/engine/adventure.ts, app/src/engine/adventureImport.ts, app/src/AdventureEditor.tsx,
app/src/AdventureCast.tsx, tools/combat-sim/encounters.json and test/fingerprint.ts (v0.30 pinned to the old Wits),
playtest/v0.32/ (version links), CLAUDE.md, docs/decisions.md.
