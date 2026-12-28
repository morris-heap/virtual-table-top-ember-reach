### 2026-12-28 — Equipment, and attacks worked out from it (VTTER-357)

**Decision:** Product rules for the companion app. No game rule or number changes. This replaces point 3 of
[the weapon table](2026-12-19-longbow-and-weapon-table.md), and moves the table of its point 2.

1. **What a character carries is a list of items.** An item is a row of one of the GameSet's tables, with a name of the player's own if they
   like, or something written in by hand with its own words. Each has a count. Counting shots down is left out.
2. **Armor and a shield stay in their own fields,** one of each. They are picked and shown with the equipment, and entered nowhere else.
3. **A property is data:** an id, a value if it has one, a short label, and the rule that tapping the label shows. The app works out the die,
   grip, Attribute, range and Dodge. The rest (reloading, misfire, wet powder, Perils, hitting a whole zone) is a reminder.
4. **An attack made from an item remembers which, and the grip.** One tap adds it. Its To hit and damage are never stored: they are worked out by the
   GameSet's formulas each time they are read, so they keep up with the character. A number the player types over wins, with a warning that
   shows both, as in [rolling from the sheet](2026-12-22-roll-from-the-sheet.md).
5. **A row with two dice is offered once for each grip.** Unarmed is always there. So is each attack spell the character knows, rolled with
   the casting Attribute and Spellcraft.
6. **Fights and practice rolls read the item and the grip, never the words,** so a renamed weapon rolls as its type, and what else is carried
   changes nothing. An attack written by hand is still read by its words, and rolls the die it shows.
7. **Nothing saved changes by itself.** Attacks from before stay written by hand. The player may link one to an item, and may write a linked one
   out again. When an item or a spell goes, its attack is written out as it last read, never lost.
8. **A Calling's kit adds its things as items,** and asks where the kit has a choice.
9. **Stored ids:** a table's, a row's and a grip's `id` are on saved characters, so none is ever renamed or removed.

**Why:** Cameron asked for it on 2026-12-27: an attack went stale as soon as an Attribute rose, a weapon with a name of its own rolled as the
wrong type, and one two-handed weapon made every versatile weapon roll d10. The ticket left four points open (old attacks, which properties work by
themselves, kits and counts), and this takes its suggestions.

**Affects:** `data/gamesets/emberreach/equipment.json` (new, with §7.1 and §7.2 out of `data/character.json`), `sheet.json`, `screen.json`, `combat.json` and
`callings.json` beside it, `api/src/sheet-definition.ts`, `api/src/sheet.ts`, `api/src/migrate.ts`, `app/src/engine/equipment.ts`, `app/src/engine/gameset/attacks.ts`,
`app/src/characters/EquipmentEdit.tsx`, `tools/importer/src/gameset/combat.ts`.
