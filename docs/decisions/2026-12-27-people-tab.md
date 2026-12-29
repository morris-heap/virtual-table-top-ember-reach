### 2026-12-27 — A People tab, and NPCs who stay met (VTTER-350)

**Decision:** Product rules for the companion app. No game rule changes.

1. **A People tab at the table**, between Table and GM, for every member. It holds portraits in three groups: **Foes, Characters, NPCs**.
   Picking one opens it large, whole and uncropped, with their name, and an NPC's attitude if you may know it. Looking changes nothing for
   anyone else.
2. **Foes** are those in the fight and the foe tokens you can see. Several of a kind are one picture.
3. **An NPC the GM has shown stays viewable** after the scene, as met earlier, until the GM hides them or the adventure ends. One shown only as
   a token is there while the token is.
4. **In a new scene, someone met earlier stays under "met earlier"** until the GM shows them there, even if the scene lists them. The app never
   says that they are present before the GM does.
5. **The GM can hide anyone met earlier from any scene.** That takes them from every player and closes their close-up. The GM may look at
   everyone, shown or not, and sees who is hidden from players.
6. **A new NPC or foe portrait is saved larger**, up to 1024 pixels high, within the same file size. Older ones open at the size they have.

*Amended 2026-12-29 ([VTTER-373](2026-12-29-people-button.md)): a button on the stage opens the portraits, and there is no People tab.*

**Why:** Cameron asked on 2026-12-24 for portraits players can look at whenever they want, and up close. A notice on the main screen when an NPC is
revealed was in the ticket; Heath chose the tab alone for now, to be refined in later tickets.

**Affects:** `api/` (`scenePeople`, `setStage`, `stage.met`), `app/` (`PeoplePanel.tsx`, `engine/gallery.ts`, `ScenePeople.tsx`), `data/app.json`,
[ADR 0022](../adr/0022-npc-and-foe-portraits.md). It amends points 3 and 4 of [NPC and foe portraits](2026-12-22-npc-and-foe-portraits.md) and
point 1 of [the side panel's tabs](2026-12-25-side-panel-tabs.md).
