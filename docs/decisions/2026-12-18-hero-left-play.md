### 2026-12-18 — A hero who has left play (VTTER-159)

**In short:** Rules unchanged. A hero record has `leftPlay` (`{ cause, at }`, absent while in play), the same for every GameSet; the causes are the GameSet's own (`data/gamesets/<id>/hero.json`; Emberreach: Died, Lost to chaos). Not called Fallen. Only the end-of-adventure write-back sets it (repeat keeps the first); a save that leaves it out keeps it. The owner may clear it after a confirm, which makes the hero playable again: a stopgap until sealing (VTTER-244), with the rule in one API function. Such heroes stay on the Characters list under **No longer in play** (hidden when empty), tagged with the cause, readable; left out of the Game hero picker and refused by the API.

**Decision:** Product rules for the companion app. No change to the d20 rules, so the core rules stay at **v0.32**.
This fills the gap in point 7 of [a hero's live state](2026-12-06-hero-live-state.md) ("Death needs a field"), as
amended by [write-back carries v0.28 state](2026-12-08-write-back-v0-28.md).

1. **The field.** A hero record has `leftPlay`: absent while the hero is in play, otherwise `{ cause, at }`, the cause
   and the time the API recorded it. The field is the same for every GameSet. **The causes are the GameSet's own**
   (`data/gamesets/<id>/hero.json`), never a list in shared code. Emberreach has two: **Died** (§6.6, three failed
   death rolls or after a Last Stand) and **Lost to chaos** (§8.3). It is not called *Fallen*: in Emberreach that word
   will mean only heroes who died.
2. **Who sets it.** Only the end-of-adventure write-back sets it (VTTER-229), and setting it twice keeps the first
   cause and time. The owner's save never sets or changes it, and a save that leaves it out keeps what is stored.
3. **The owner may clear it**, after a confirm, to bring the hero back by story. Clearing makes the hero playable
   again. This is a **stopgap**: permanent death comes with sealing (VTTER-244, epic VTTER-243). The rule for who may
   clear the mark lives in one API function (`leftPlayOnSave`, `api/src/left-play.ts`) so sealing can tighten it.
4. **Characters list.** Such heroes stay on the list, in their own group **No longer in play** below the active
   ones, each tagged with its cause's label from the GameSet. The group is hidden when empty. They are never hidden or
   deleted, and can be opened and read.
5. **Games.** A hero out of play is left out of the Game hero picker, and the API refuses it (409).

Out of scope here: sealing, snapshots, a permanent death setting, the Legends page, the VTTER-247 renames, and the
placeholder names Eternal Flame, Reach-Tamer and Reach-Claimed.

**Why:**
- The write-back has to record death and loss to chaos, and the hero record had nowhere to put them.
- Other GameSets will take heroes out of play for their own reasons, so the field is generic and the causes are data.
- The sheet is the owner's own, and a player can already edit Wounds and death rolls; letting them clear the mark
  keeps that true until sealing decides when it becomes permanent.
- Leaving the field out of a save keeps it, so an older copy of the sheet can never undo the write-back or bring back
  a mark the owner cleared.

**Affects:** data/gamesets/emberreach/hero.json, api/src/left-play.ts, api/src/sheet.ts, api/src/handler.ts,
api/src/store.ts, app (Characters list, Game hero picker, character page), sheets/character-sheet.md,
tools/importer/coverage/emberreach/character.json. Later: the write-back (VTTER-229) calls `markLeftPlay`.
