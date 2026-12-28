### 2026-12-19 — A longbow is a bow; the weapon table in `/data` (VTTER-178)

*Amended 2026-12-28 (VTTER-357): point 3 is replaced by [equipment and attacks worked out from it](2026-12-28-equipment-and-attacks.md), and the table is in
`data/gamesets/emberreach/equipment.json`.*

**In short:** Core rules stay **v0.32**: no number changes. A longbow or shortbow uses the Bow row (d8, Grace, range far), so the Longshot kit and the playtest hero stand. §7.1 is in `data/character.json` (`weapons`, `gunpowder`). A sheet attack can be added from the table, filled in from the character's numbers, and is then plain text the player edits.

**Decision:** The core rules stay at **v0.32**: this names an example, and no number changes.

1. A **longbow** is a bow, as a shortbow is: d8, Grace, range far. The §7.1 row reads "Bow (shortbow, longbow) / sling".
   The Longshot kit (§7.3) and the playtest Longshot (d8) stand as written.
2. The whole weapon table and the gunpowder rules (Loud, Misfire, Wet powder, the price of powder and shot) are in
   `data/character.json`, as `weapons` and `gunpowder`.
3. A character's attack can be added from the table. To hit and damage are filled in from the Attributes and ranks the
   character has then. What is stored is an ordinary attack the player can edit, so an attack written by hand works as
   before, and an attack doesn't change by itself when an Attribute goes up.

**Why:**
- The Longshot kit named a weapon the table didn't have.
- A separate longbow at d10 (average 5.5, against 4.5 for d8) would match the crossbow without its cost, a Move to
  reload, so nobody would take the crossbow.
- The table's row says what the weapon does, and the sheet's screen says how a row becomes an attack, so no code names a
  weapon ([GameSets, not code](2026-12-18-gamesets-not-code.md)).

**Affects:** `rules/core-rules.md` §7.1, `data/character.json`, `data/gamesets/emberreach/screen.json`,
`data/gamesets/shipped.json`, `app/src/engine/sheetScreen.ts`, `app/src/engine/sheet.ts`,
`app/src/characters/SheetEdit.tsx`, `tools/importer/coverage/emberreach/character.json`.
