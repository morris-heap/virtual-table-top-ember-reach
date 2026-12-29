### 2026-12-29 — Taunt reaches every foe within Near, and the crew agrees to go all in (VTTER-374)

**In short:** Core rules **v0.51**. *Taunt* is an area: every foe within Near must target you or take a Peril. It costs what it did.
A crew all in happens only if every player agrees before the roll.

**Decision:** Cameron settled both on 2026-12-29.

1. **Taunt** (Action, 1 Ember): every foe within **Near** (2 hexes on a map) must target you on its next turn, or take a Peril on every
   attack. You pick no target. It lasts as long as before.
2. **Crew all in:** any player may call for it. Every other player is asked, and one *no* drops it. No chip leaves anyone until all
   have said yes. It is still once an adventure, with at least 3 chips each.

**Why:** An Anchor holds a line, and pulling one foe of a crowd did little for an Action and an Ember.

**The math:** a foe with Attack DC 12 and 2d4 damage goes for a friend with Dodge +1 instead of the Anchor.

| The friend's dodge | Dodged | Glancing hit | Full hit | Expected damage |
|---|---|---|---|---|
| No Taunt | 50% | 15% | 35% | 2.1 |
| Taunted (a d4 Peril on the foe) | 62.5% | 15% | 22.5% | 1.5 |

Each taunted foe that ignores the Anchor deals about 0.6 less. With three foes within Near that is 1.9 a round, where the old Taunt gave
0.6. The larger part is where the attacks go, which depends on what the GM picks, so it isn't in these numbers.

**Not modelled:** the combat simulator has no Taunt, so no fight results changed.

**Affects:** `rules/core-rules.md` §3 and §6.7, `rules/quickstart.md`, `playtest/v0.32/`, `data/gamesets/emberreach/callings.json` and
`combat.json` (version 0.35.50), `tools/importer/coverage/emberreach/`.
