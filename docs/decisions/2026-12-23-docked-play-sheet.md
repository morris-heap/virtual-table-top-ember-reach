### 2026-12-23 — The docked character sheet (VTTER-261)

**In short:** Anyone's character opens in one drawer at the table, with its main numbers and live values, laid out by the GameSet.
The whole sheet is a tap away, without what is private to its player.

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **The GameSet lays it out.** `play` in its `screen.json` lists blocks in order: `numbers`, `totals`, `table` and `group` (which may `fold`, VTTER-312), as the
   sheet has them, and `live`, which draws live values by id, each by its type. The app names no stat. With no `play`, the drawer
   shows the live values in their own order.
2. **The API works out the numbers** a layout names and sends them for every character at the table (`stats` in the live view). So
   what `play` names is public to the table, and it may not name a private field, or a number worked out from one.
3. **A table's rows and the full sheet** come from the sheet each member may read
   ([the GM panel and the party](2026-12-23-gm-panel-and-party.md)). A name in the party opens this drawer, and Full sheet opens the
   rest, with its values at the table now. Only the owner rolls from either.
4. **Who may change what is unchanged:** a player their own character, the GM anyone's, and nobody between sessions but the GM.
5. **A tap rolls only when a roll is behind it.** A stat rolls a check of your own while the table is in play. An attack is a practice roll
   outside a fight; in a fight it is the real attack, offered only when the fight offers it.

**Why:**
- A player looks at the same few numbers all session, so they come first and fit half a phone.
- Players ask each other "what's your Dodge?" all the time. The answer gives nothing away.

**Affects:** `data/gamesets/emberreach/screen.json` (0.35.13), `app/src/PlaySheet.tsx`, `app/src/TableSheet.tsx`, `app/src/engine/playSheet.ts`,
`app/src/engine/sheetScreen.ts`, `api/src/handler.ts` (`liveView`), `tools/importer/src/gameset/sections.ts`,
[ADR 0017](../adr/0017-live-shared-table.md), VTTER-261. No rules text.
