### 2026-12-23 — Pinning Shot lasts through the foe's next turn (VTTER-313)

**In short:** Core rules **v0.38**. A foe hit by *Pinning Shot* can't move on its next turn.

**Decision:** Approved by Cameron on 2026-12-23.

1. ***Pinning Shot*: when you hit, the target's Speed drops to 0 until the end of its next turn.** It was "until its next turn".
2. **Nothing else about it changes.** It costs nothing extra, a Glancing hit doesn't pin, and the foe can still attack what it can reach.

**Why:**
- A foe moves on its own turn. A pin that ended as that turn started was gone before the foe would normally move, so the talent rarely did
  anything.
- Rooted, Stunned and Blind already run to the end of the next turn, so this is the same timing.
- No dice odds change. The combat simulator doesn't model *Pinning Shot*, so its numbers stay the same.

**Affects:** `rules/core-rules.md` (Driftchaser talents), `playtest/v0.32/`, `README.md`, `CLAUDE.md`,
`data/gamesets/emberreach/callings.json` and `tools/importer/drafts/emberreach.json` (0.35.18),
`tools/importer/coverage/emberreach/character.json`, `app/src/engine/gameset/emberreach-talents.test.ts`.
