### 2026-12-08 — The bestiary takes the lore's creatures (VTTER-200)

**In short:** Every bestiary foe renamed from the lore list, one broken rule each; numbers unchanged. The Sinkerjaw's Haul In Grabs and drags toward deep water; no creature deals fire damage (plain damage or lightning, Prone instead of Aflame). `soulless` and `reach-leak` replace `undead`. Saved foes and map Entity references are translated on read (`data/foe-renames.json`), exact match only.

**Decision:** GM guide **v0.7** and core rules **v0.30** stay where they are. Names, descriptions and ability flavor
change, from [the bestiary list](../lore/bestiary-renames.md). No number changes; point 2 lists the effects that do.

1. **Every bestiary foe is renamed** as the list says. Each is a normal-sounding thing with one rule of reality broken
   (size, gravity, time or space). Its first trait line is its description, and its ability names and flavor are
   written around the broken rule. No new foe text uses "ash" or "corsair".
2. **Every number stays.** These effects change, at the user's request:
   - **Sinkerjaw:** *Haul In* (2 Dread) pulls a hero next to it and Grabs them (escape DC 13), and a held hero is
     dragged one zone toward deep water at the start of each round, in place of the Chain Warden's Peril.
   - **No fire left on the creatures** (the user's review). The Thudpup, Gale Ray, Isleback and the Unraveler's Final
     Rule deal plain damage, and the Storm Eel lightning. The Thudpup loses its fire immunity. The Gale Ray can't be
     knocked Prone, the Isleback can't be pushed, Grabbed or knocked Prone, and the Storm Eel is immune to lightning,
     each in place of a fire immunity. Happy Landing and Forked Lightning knock targets Prone instead of setting them
     Aflame. The Grubbin's Scald Pot, from the adventure, still makes a hero Aflame, and the Grabby Orchard still takes
     double damage from fire.
   - **Unraveler:** its phases unpick gravity, then light, and *Call the Court* summons Will-Readers.
   - **Grabby Orchard:** *Grasping Roots* Grabs (it said Held, which the rules don't define).
   - **Sore Loser:** the seal that stops it rising is the Flamekeepers' seal.
   - **Thunder Heron:** *Thunderclap* still says Deafened, which the rules don't define. Its line says the GM rules on
     it until a condition is written.
3. **Tags:** `soulless` replaces `undead`, and `reach-leak` marks the Mistmimic, the Echoling and the Unraveler. A
   Soulless foe's "Undead." line becomes "Soulless."; a Reach Leak gets a line saying it is dispersed, not killed.
   Foes whose old block was undead but who aren't Soulless in the list (the Shellknight) lose the tag.
4. **Saved data is translated on read** (`data/foe-renames.json`, `api/src/migrate.ts`): a saved foe whose name is
   still an old bestiary name gets the new one, and each of its lines that still equals our old text gets the new
   line, or loses it if the new block has none; its damage text changes the same way, with the same numbers.
   "Undead. Immune to fear and poison." becomes "Soulless. ..." on any foe. A map Entity whose foe reference is
   an old name points at the new one. Exact match only, safe to run twice, never rewriting what an author typed. It
   runs in the API store, on saves (`parseAdventure`, map parsing) and in the app's reads.
5. **Not in this change:** the old Boss turn lines on the Queen of the Upside Lake, the Unraveler and the Sore Loser,
   and the Barnacle Hulk's "Foes' Phase" line, which VTTER-180 rebalances. The NPC library is unchanged.

**Why:** The user's lore: creatures unique to the Emberreach, chaotic and whimsical, with nothing borrowed from other
games' monster lists.

**The Pocketwarden's** bestiary block is rewritten to match the adventure: a description, the Bottomless Spark, and
grouped traits for Upend him, Inside a pocket, The heart and Bring him back.

**Affects:** data/bestiary.json, data/foe-renames.json, api/src/migrate.ts, api/src/store.ts, api/src/adventure.ts,
api/src/map.ts, app/src/engine/mapModel.ts, app/src/api/client.ts, app/src/AdventureLibrary.tsx, rules/gm-guide.md
(§3), rules/core-rules.md (§6.10 example), docs/map-model/data-model.md, docs/object-model/README.md, tests.
