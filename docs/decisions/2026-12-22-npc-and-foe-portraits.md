### 2026-12-22 — Portraits for NPCs and foes (VTTER-224)

**Decision:** Product rules for the companion app. No game rule changes.

1. **An author gives each NPC and foe of their adventure a portrait**, in the adventure editor, with the formats, size and
   conversion of a character's portrait. It belongs to the saved adventure: it goes when its entry or the adventure does.
2. **It shows in three places at the table:** on the token, in the fight tracker, and beside an NPC in the scene. With no
   portrait, or one that won't load, initials on a colour show instead.
3. **A player gets a portrait only while they can see who it is of:** a token the GM has shown on the stage map, a foe in the
   fight, or an NPC the GM has shown in the scene. The API works it out from the live table each time, so hiding someone
   takes the portrait away. Nothing says that anyone else is there.
4. **The GM shows an NPC in the current scene** with a button, and can hide them again. Players see their name and portrait, and
   nothing else. Moving to another scene, or ending the adventure, starts with nobody shown.
5. **A built-in adventure's portraits ship with the app** as files its entries name, and follow the same rule. Someone who
   guesses a file's address can open it: they are ours, and not a secret worth a private store.

*Amended 2026-12-27 ([VTTER-350](2026-12-27-people-tab.md)): an NPC the GM has shown stays viewable, as met earlier, after the scene changes, until
the GM hides them or the adventure ends.*

**Why:** Faces make the people of an adventure easier to tell apart, but a face, a name or even an id in an address can give a
twist away. Rule 3 keeps one test for all three places.

**Affects:** `api/` (portrait stores, the live table's stage, `/adventures/:id/portraits`, `/games/:id/portraits`), `app/`
(adventure editor, stage map, fight tracker, Game page), [ADR 0022](../adr/0022-npc-and-foe-portraits.md).
