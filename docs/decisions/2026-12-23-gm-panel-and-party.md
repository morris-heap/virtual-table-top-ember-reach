### 2026-12-23 — The GM panel, the party for everyone, and the players' view (VTTER-233)

**In short:** What only the GM has is in one panel, a fifth tab on a phone. Everyone reads every character's live values and may open their sheet, but a private field stays with its player. The GM can look at exactly what players are sent.

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **The GM panel holds everything only the GM has:** the scene and its images, checks, the fight's controls and the foes' own
   values, every live value, rests, counters, attitudes and the adventure. Table is what everyone reads.
2. **The party is for everyone, in a fight or not.** A row shows each value that has a maximum, and any other once it is more than
   nothing. The GameSet's live properties say what there is; the page names none.
3. **Anyone at the table may read a character's sheet.** Nobody changes one there. A field the GameSet marks private (Emberreach:
   Notes) goes to its player alone, not to the GM.
4. **A character's portrait is seen by the tables it is brought to,** and by nobody else.
5. **The players' view comes from the API,** through the same filters as a player's, for one with no character. A page never works
   it out from the GM's own view.

**Why:**
- Everything in one Table panel hid the GM's controls among what everyone reads.
- Notes are written for oneself. A surprise for the table, or the GM, belongs there safely.
- A preview made in the page could miss a leak in what is really sent.

**Affects:** `api/src/handler.ts`, `api/src/sheet.ts`, `api/src/sheet-definition.ts`, `app/src/GmPanel.tsx`, `app/src/PartyStrip.tsx`,
`app/src/TableSheet.tsx`, `data/gamesets/emberreach/sheet.json` (0.35.12), [ADR 0025](../adr/0025-characters-at-the-table.md),
VTTER-233. No rules text.
