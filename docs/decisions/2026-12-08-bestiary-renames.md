### 2026-12-08 — The bestiary takes the lore's creatures (VTTER-200)

**Decision:** GM guide **v0.7** and core rules **v0.30** stay where they are. Only names, descriptions and ability
flavor change, from [the bestiary list](../lore/bestiary-renames.md).

1. **Every bestiary foe is renamed** as the list says. Each is a normal-sounding thing with one rule of reality broken
   (size, gravity, time or space). Its first trait line is its description, and its ability names and flavor are
   written around the broken rule. No new foe text uses "ash" or "corsair".
2. **Numbers and effects stay,** with one exception: the **Sinkerjaw**'s *Haul In* (2 Dread) pulls a hero next to it
   and Grabs them (escape DC 13), and a held hero is dragged one zone toward deep water at the start of each round. It
   replaces the Chain Warden's Peril, as the list asks.
3. **Tags:** `soulless` replaces `undead`, and `reach-leak` marks the Mistmimic, the Echoling and the Unraveler. A
   Soulless foe's "Undead." line becomes "Soulless."; a Reach Leak gets a line saying it is dispersed, not killed.
   Foes whose old block was undead but who aren't Soulless in the list (the Shellknight) lose the tag.
4. **Saved data is translated on read** (`data/foe-renames.json`, `api/src/migrate.ts`): a saved foe whose name is
   still an old bestiary name gets the new one, and each of its lines that still equals our old text gets the new
   line. "Undead. Immune to fear and poison." becomes "Soulless. ..." on any foe. A map Entity whose foe reference is
   an old name points at the new one. Exact match only, safe to run twice, never rewriting what an author typed. It
   runs in the API store, on saves (`parseAdventure`, map parsing) and in the app's reads.
5. **Not in this change:** the old Boss turn lines on the Queen of the Upside Lake, the Unraveler and the Sore Loser,
   and the Barnacle Hulk's "Foes' Phase" line, which VTTER-180 rebalances. The NPC library is unchanged.

**Why:** The user's lore: creatures unique to the Emberreach, chaotic and whimsical, with nothing borrowed from other
games' monster lists.

**Affects:** data/bestiary.json, data/foe-renames.json, api/src/migrate.ts, api/src/store.ts, api/src/adventure.ts,
api/src/map.ts, app/src/engine/mapModel.ts, app/src/api/client.ts, app/src/AdventureLibrary.tsx, rules/gm-guide.md
(§3), rules/core-rules.md (§6.10 example), docs/map-model/data-model.md, docs/object-model/README.md, tests.
