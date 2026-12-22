### 2026-11-29 — Environment space is now Surface (VTTER-127)

**In short:** The map kind Environment space is called **Surface** everywhere people read it. The stored kind id stays `space`, so saved maps are unchanged.

**Decision:** A naming change for maps. No change to the d20 rules, so the rules stay at **v0.4**.

1. The map kind **Environment space** is called **Surface** in the app, the docs and the *Emberreach VTT Design*
   whiteboard. Its meaning doesn't change: one or more hexes sharing ground conditions.
2. **The stored kind id stays `space`**, so saved maps and the API are unchanged.
3. It isn't the cartography program's *Surface*, which also covered regions and storeys. Those are still **Enclosures**.
4. Older decision entries and finished Jira items keep the old name, as a record.

**Why:**
- The user chose the name. It fits Materials (VTTER-127): a Surface is ground made of a material.

**Affects:** data/map.json (the kind's label), app/ (tests and comments), docs/map-model/, docs/object-model/README.md,
docs/adr/0011-layered-map-objects.md, docs/mockups/map-editor.html, notes in the 2026-11-26 and 2026-11-27 map
decisions, the whiteboard, and VTTER-127 and VTTER-141.
