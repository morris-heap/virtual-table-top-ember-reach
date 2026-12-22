### 2026-11-29 — Universal GameSets, and Fissionbreak (amends 2026-11-25) (VTTER-130)

**In short:** See the scope lock above. Adventure and Scenario are different objects. A Side is a Property of an Entity, not an object. Only we make GameSets, and they are only PropertyTables, effects included. Battles use server-rolled dice. Emberreach's rules are unchanged. Fissionbreak v0.1 is provisional. Nothing is built.

**Decision:** Product scope for the companion app. Emberreach's rules don't change, so they stay at **v0.4**.

1. **The app runs more than one game.** A **GameSet** holds all the data, logic and elements of one game. This reverses
   "a system builder for other RPGs" in the 2026-11-25 scope lock.
2. **Most things are stored as PropertyTables**, in a JSON shape. **Property** is an atomic data item, and
   **PropertyTable** is a Property which contains multiple Properties, as on the design whiteboard. Emberreach becomes
   the first GameSet.
3. **Only we make GameSets for now.** There is no GameSet editor for users.
4. **Adventure and Scenario are different objects.** An RPG Game is played from an Adventure and a battle Game from a
   Scenario. The GameSet says which it uses.
5. **A battle can have three or more Sides.** A Side is not an object: it is a Property of an Entity and a PropertyTable
   on a Scenario. Emberreach's Sides (Heroes and Foes) come from its GameSet.
6. **The GameSet chooses its movement type.** The app builds a type when a GameSet needs it.
7. **Fissionbreak is the second GameSet:** an original mech battle game with its own rules
   ([v0.1 draft](../../rules/fissionbreak.md)), made to test the Scenario side of the model. Its numbers are provisional.
8. **A GameSet is only PropertyTables, its effects included** ([effects](../object-model/effects.md)). The app carries out
   a small fixed set of basic actions. No loops, no effect that applies itself, no scripting.
9. **Battles use server-rolled dice.** Co-op games may trust a player's device.
10. **A thin slice comes first:** two Frames with no network, then one Emberreach attack that matches today's engine.
11. **Unchanged:** dynamic lighting, 3D terrain, a user scripting language, a content marketplace and built-in video or
   voice stay out of scope. Fog of war stays in. Joining a Game is free. Original content only, for every GameSet we ship.

**Why:**
- The user wants the app to play other games, and to add one mostly as data.
- Property tables already work for maps, where a new type or Property is a change to `/data` and not to the schema.
- Games like skirmish and fleet battles have no story or GM, so an Adventure doesn't describe them.
- The cost the 2026-11-25 entry warned about was accepted: generic automation is slower to build and less deep than
  Emberreach-only automation.

**Affects:** docs/decisions.md (scope lock), CLAUDE.md, README.md, docs/object-model/,
docs/adr/0014-gamesets-and-property-tables.md, docs/adr/0006-games.md, docs/adr/0011-layered-map-objects.md,
docs/map-model/README.md, docs/decisions/2026-11-25-automate-our-own-rules.md, rules/fissionbreak.md,
.claude/skills/create-plan/SKILL.md, and the *Emberreach VTT Design* whiteboard. No app, API or `data/` changes.
