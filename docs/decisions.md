# Design Decisions Log

Locked decisions. Agents: don't contradict these without the user's approval. This file is loaded into every
session, so it holds only the rules most tasks need, plus a one-line digest of every other decision. **Each full
entry (Decision, Why, Affects) is its own file in [decisions/](decisions/).** Open the file when you work in that
area, and before you change anything its digest touches.

**Adding a decision:** write `docs/decisions/YYYY-MM-DD-slug.md` (format below), add its row at the top of the
table, and update the affected rules files in the same change. Newest first.

Entry format: `### YYYY-MM-DD — Title` · **Decision** · **Why** · **Affects** (files)

---

## Game identity (2026-11-19, v0.1) — locked

[Full entry](decisions/2026-11-19-v0-1-foundation.md). Everything else in the v0.1 files was provisional.

1. **Core roll:** d20 + Attribute + Skill rank vs DC (8/12/16/20/24).
2. **Degrees of result:** strong success (beat the DC by 5+), success, success at a cost (miss by 1–3), failure,
   Natural 20 Triumph, Natural 1 Fumble.
3. **Boons/Banes** add or subtract a die (d4 → d6 → d8) and cancel one-for-one.
4. **Players roll all dice.** The GM uses fixed DCs. Heroes roll to hit and to dodge.
5. **Grit + Wounds:** damage comes off Grit first. At 0 Grit, hits become Wounds. Each Wound is a lasting Bane.
   Filling all Wound slots means Down.
6. **Side-based turns:** a Heroes' Phase (any order), then a Foes' Phase.
7. **Shared pools:** party Momentum vs the GM's Dread.
8. **Attributes are flat modifiers** (Might, Grace, Wits, Lore, Spirit, Presence). Starting Attributes are a
   point-buy: 6 points, max +3 on one Attribute, one may drop to −1 for a 7th point (amended 2026-12-06,
   [VTTER-168](decisions/2026-12-06-attribute-point-buy.md)).
9. **Original IP only:** our own setting (Emberreach) and terms. No copied names or text from other games.

**Changed 2026-12-14 (v0.31):** the Ember deck replaces initiative, and a card buys a whole turn
([ember deck](decisions/2026-12-14-ember-deck-turns.md)). Since v0.32 a foe group's extra cards buy bonus attacks,
not more turns: every foe acts once a round ([foe groups](decisions/2026-12-15-foe-groups-act-once.md)). #4 holds in the Storyteller GM style; a Dice-rolling GM style
with identical odds is a per-Game option ([two GM styles](decisions/2026-12-14-two-gm-styles.md)). Damage dice explode
on a gamble, and every critical doubles damage ([dice damage](decisions/2026-12-14-dice-damage.md)).
Under #7, Heat is no longer a shared pool: each hero holds their own chips, and the GM's pot is Dread
([chips are Heat](decisions/2026-12-14-chips-are-heat.md)).

**Changed 2026-12-08 (v0.28):** #6 is replaced by [initiative](decisions/2026-12-08-initiative-and-boss-turns.md),
and under #4 the GM now rolls foe initiative. Boons, Banes and Momentum are now Plunder, Peril and Heat, and the
Hexer is the Rifter ([v0.28](decisions/2026-12-08-rules-v0-28.md)). That applies to the lists below too.

## Settled rules (2026-11-21, v0.2) — locked

[Full entry](decisions/2026-11-21-v0-2-open-questions.md), with the numbers behind each choice.

1. **Many foes:** a Minion swarm (3–6) makes one attack per round, and the target dodges it once. Each foe attack
   is one dodge roll. An area attack means each hero in it rolls once.
2. **Wound Banes:** for each Wound, roll **d6** to pick the Attribute (1 Might, 2 Grace, 3 Wits, 4 Lore, 5 Spirit,
   6 Presence). Every Test with that Attribute takes a Bane, and repeats stack (d4 → d6 → d8).
3. **Momentum:** cap **6**, and the pool **empties to 0 at the end of each scene**.
4. **Success at a cost on attacks = Glancing hit:** half damage (round down), and on-hit effects don't trigger.
   Spells keep Strain.
5. **Ember:** one shared pool. Forge Lance costs 3 Ember.
6. **Hexer base Grit is 8 + 3/level.**
7. **Defense:** heroes have **Dodge** (Grace + armor + shield) and **Will** (Spirit). Defense and Resolve are
   foe-only DCs; a foe with no listed Resolve uses its Defense. Shield Wall, Ember Shield and Ward of Flame give
   +Dodge. Iron Oath gives +2 Will.
8. **Name:** keep *Emberreach* as the working title. Run a formal trademark search before any public release.

**Changed 2026-12-14 (v0.31):** #3 is replaced. Heat is personal **chips** that carry over, capped at 5 + level
([chips are Heat](decisions/2026-12-14-chips-are-heat.md)). Under #7, a hero has a Defense of 12 + Dodge
in the Dice-rolling GM style only ([two GM styles](decisions/2026-12-14-two-gm-styles.md)).

## Scope lock (2026-11-25, VTTER-92; amended 2026-11-26 and 2026-11-29) — locked

[Full entry](decisions/2026-11-25-automate-our-own-rules.md) · [fog of war amendment](decisions/2026-11-26-fog-of-war.md) ·
[GameSets amendment](decisions/2026-11-29-universal-gamesets.md).
The app runs games defined by **GameSets that we make**, and automates each one's rules. Emberreach (an RPG, played from
an Adventure) is the first, and Fissionbreak (mech battles, played from a Scenario) is the second. The numbered
Emberreach rules above apply to Emberreach only.

- **In scope:** GameSets built from Properties and PropertyTables ([object model](object-model/README.md)), battles with
  two or more Sides, a movement type chosen by the GameSet, rules automation read from `/data`, the combat tracker (initiative order since 2026-12-08), a live shared table (VTTER-87), a
  shared roll log, simple image-and-token maps, a GM-only layer, slabs, and fog of war as a GM setting (party or
  per-token vision, filtered by the API, shipped after VTTER-87).
- **Out of scope:** dynamic lighting, 3D terrain and sculpting, a user scripting language, a GameSet editor for
  users (for now), a content marketplace, built-in video or voice.
- **Players never buy in to join.** A GM's Game is free for every member.
- **Party size has no hard cap.** Five heroes is advice (`party.recommendedMax`): warn, never block, and count
  **heroes**, not members.

## Everything else

| Date | Decision (ticket) | Locked rule in one line | Full entry |
|---|---|---|---|
| 12-15 | Map objects drawn from stored shapes (VTTER-216) | Rules unchanged. An object may store its drawn shape (rect, ellipse, polygon on a Surface, Enclosure or fill Route; a wall line on a wall or fence), drawn exactly. `at` stays the rules layer, worked out from the shape: hexes whose centres are inside; edges a wall's line crosses an odd number of times between the two hex centres. Fog and sight follow hexes. Painting hexes drops the shape after a warning. No angle snapping; doors on whole edges. The Dungeon generator stores its rooms', hallways' and walls' shapes. ≤ 64 points per shape. [ADR 0016](adr/0016-stored-map-shapes.md). | [file](decisions/2026-12-15-stored-map-shapes.md) |
| 12-15 | The Dungeon generator grows from its rooms (VTTER-213) | Rules unchanged. Boss room and antechamber at one end, entrance at the other, a trunk of Halls between, side Halls as districts, then rooms that belong with each (table), sharing a wall or down a straight hallway lined up on the middle of a side. Plan by area: small 10–14 rooms, 1 Hall, boss 11 × 8, hallways ≤ 6; medium 26–34, 3, 15 × 11, ≤ 10; large 70–90, 8–13, 21 × 16, ≤ 10. Hallways 1 wide (2 between hubs), ≥ 3 long, one door at the room served, an archway at the other end. A hex of rock between anything not joined (replaces VTTER-212's 3-hex gap). Secret rooms behind a secret door in a shared wall; no secret passages or winding tunnels. Cells behind gates. | [file](decisions/2026-12-15-dungeon-layout.md) |
| 12-15 | How doors are drawn (VTTER-208) | Rules unchanged. A door is a light panel 0.6 thick (walls stay 0.26), outlined, shaded on its screen right and bottom sides, straight on the smoothed wall, above walls. Joined edges make a double door: two panels, drawn once, the wall cut away behind it. A generated double door covers the 4 edges beside two room hexes (amends 12-15 "two edges"). A locked door shows an upright keyhole per panel; other locked things keep the padlock. A picked Material still colours it. | [file](decisions/2026-12-15-door-look.md) |
| 12-15 | Map editor refinements (VTTER-207) | Rules unchanged. A shut door blocks movement (amends 11-27 ×2). Locks: Attribute + skill + DC, default Grace + Sleight DC 12. Magic portals in linked pairs. Hazards on any Static Object, an Interact trigger, a name and a damage type the rules name. Patrol Routes linked from Entities. Dungeon generator: doors (secret doors only into Hidden secret rooms), a Boss room, walls layered on each room with a seeded material, tunnels and grottos with underground lakes. Variants are looks only and follow the material (a stone altar: marble; a wooden table: oak; a Liquid lake: lava), Wildlife its Animal list. Ocean, Sea, Lake, Pond, Water and Puddle are Liquid, with their depth on the type. Double doors onto wide hallways. Static sizes set the footprint; height is shown only. Wildlife: an Entity with no stats, never in combat, in the player view unless GM-only or Hidden. | [file](decisions/2026-12-15-map-editor-refinements.md) |
| 12-15 | Every foe acts once a round; a cheaper Hard budget (VTTER-202) | Core rules **v0.32**, GM guide v0.9. A group of identical foes still draws one hand (all identical foes are one group), but every foe acts exactly once a round, split across the group's cards; each card after the first adds one bonus attack by any member. Swarms and Bosses unchanged; a lone foe is a group of one. A Hard encounter costs budget × 1.25 (was × 1.5). | [file](decisions/2026-12-15-foe-groups-act-once.md) |
| 12-15 | The Pocketwarden's numbers and *Inside Out* (VTTER-202) | GM guide **v0.9**. Grit 105, 2d8 + 2 damage. Phase 2 *Inside Out* at half Grit (no extra Grit, replaces the Lighthouse): every zone Difficult; once a round a big attack shown face up lands on his next turn for 3d8 + 2, on top of his two attacks; Prone takes Athletics DC 16; Oswin's redemption Test gets a Plunder. A longer phase 2 is an open question. | [file](decisions/2026-12-15-pocketwarden-inside-out.md) |
| 12-14 | The Ember deck sets turns (VTTER-204) | Core rules **v0.31**, GM guide v0.8. Replaces initiative. 52 cards + 2 Jokers; draw 1, a DC 12 Wits Test adds 1 and a Strong success 1 more (max 3). One card = one turn (Action, Fast action, Move) at its rank, interleaved, suit breaks ties. One sleeve slot; a sleeved card interrupts between actions if it outranks. Foe groups draw the same hand, a swarm 1 card; a Boss adds 1 per two heroes and has no limit. The GM rolls nothing in Storyteller style. | [file](decisions/2026-12-14-ember-deck-turns.md) |
| 12-14 | Face-card combos (VTTER-204) | Two heroes holding the same J/Q/K/A play them as one combo turn; each card adds its suit's effect (draft table); Aces explode every damage die. Two Jokers: an extra Action each and every die explodes. Foes combo only with *Packbound*, *Drilled* or a villain's Flame. | [file](decisions/2026-12-14-face-card-combos.md) |
| 12-14 | Chips are Heat (VTTER-204) | Personal chips, cap 5 + level, carry over; 3 draws from the bag a session. Bets by colour; let it ride (a won bet's chip returns to the bag unless Strong success or natural 20; a lost one becomes Dread). Dread gambles, 2 Mythic chips, and All in (at least 3 chips) replaces the Last Resort. | [file](decisions/2026-12-14-chips-are-heat.md) |
| 12-14 | Damage dice and criticals (VTTER-204) | Damage dice explode only on a gamble. Every critical doubles damage. A Strong success adds +1 weapon die. A Spark steps the weapon die up 1 at Burning, 2 at Ignited (d4 … d12, 2d6, 2d8). Foe damage is dice by average (8 → 2d6 + 1). | [file](decisions/2026-12-14-dice-damage.md) |
| 12-14 | Two GM styles (VTTER-204) | Storyteller (heroes dodge, the GM rolls nothing) or Dice-rolling (d20 + Attack DC − 10 vs 12 + Dodge, a Glancing hit by 0–2), per Game, identical odds. A foe crits 5% either way: its natural 20, or the hero's natural 1 on a dodge. | [file](decisions/2026-12-14-two-gm-styles.md) |
| 12-08 | The bestiary takes the lore's creatures (VTTER-200) | Every bestiary foe renamed from the lore list, one broken rule each; numbers unchanged. The Sinkerjaw's Haul In Grabs and drags toward deep water; no creature deals fire damage (plain damage or lightning, Prone instead of Aflame). `soulless` and `reach-leak` replace `undead`. Saved foes and map Entity references are translated on read (`data/foe-renames.json`), exact match only. | [file](decisions/2026-12-08-bestiary-renames.md) |
| 12-08 | Rules v0.30: Soulless, Reach Leaks, the Flamekeepers (VTTER-199) | Core rules **v0.30**. Soulless (no living soul: the dead, unwoken automatons, Reach Leaks; never Hollowborn) replaces undead. A Reach Leak at 0 Grit is dispersed, not killed, until a Flamekeeper casts *Seal the Breach* (2 Ember, DC 14). The Flamekeepers steady the Reach and keep the island hearts. | [file](decisions/2026-12-08-rules-v0-30.md) |
| 12-08 | The Pocketwarden replaces the Soot King (VTTER-199) | GM guide **v0.7**. Hollis, a Flamekeeper heart-warden and Ember-bearer (not Soulless) with a broken Oath and the Spark Bottomless, pockets the island's heart; Oswin is the child he saved. Same Defense, Grit, DC and damage. Pocket It and Pocket a hero cost 2 Dread; knock him Prone and shake him to empty him; a DC 14 Presence Test with Oswin in Reach redeems him. A Drift track (0–6) counts down to a hail front. | [file](decisions/2026-12-08-the-pocketwarden.md) |
| 12-08 | The Soot King's turns, foe Attributes, the cold heart (VTTER-174) | GM guide **v0.6**. Each Soot King turn is 1 Move and 2 attacks; numbers unchanged. A foe's highest Attribute is capped by tier (Minion +1, Standard +2, Elite +3, Boss +4), lowest −1, NPCs as Standard. The starter adventure is about the island's heart going cold; Oswin's sliver is a Tether. | [file](decisions/2026-12-08-soot-king-turns-and-foe-attributes.md) |
| 12-08 | Initiative and Boss turns (VTTER-172) | *Replaced 2026-12-14 by the Ember deck.* Core rules **v0.29**, GM guide v0.5. Replaces side-based turns. d20 + Wits, heroes win ties. The GM rolls foe initiative and nothing else. A Boss takes one turn per two heroes (round up), each 10 below the last; 3 Dread adds one at the end of the round; a phase change uses no turn. | [file](decisions/2026-12-08-initiative-and-boss-turns.md) |
| 12-08 | Rules v0.28 (VTTER-170) | Heat (Stoke, Flare), Plunder and Peril, Guttering, Aflame, renamed Callings and backgrounds. Riptide, Longshot, Sparks, Oathbreaks, Clashes with villain Heat. Steadying a Wayflame costs 1 Heat. Primer for flavor; the rules win. Data and app still follow v0.9. | [file](decisions/2026-12-08-rules-v0-28.md) |
| 12-08 | Write-back carries v0.28 state (VTTER-172) | The end of an adventure also writes back Oathbreaks, Spark stage, Grudge, Bad Blood and loss to chaos. | [file](decisions/2026-12-08-write-back-v0-28.md) |
| 12-08 | A ninth basic action, `note` (VTTER-172) | Shows the GM text to apply by hand, without pausing. One effect format for Sparks, spells and talents. | [file](decisions/2026-12-08-note-action.md) |
| 12-06 | Starting Attributes are a point-buy (VTTER-168) | Core rules **v0.9**. Every Attribute starts at 0 with 6 points, 1 point = +1. Max +3 before Ancestry, on one Attribute only; one may drop to −1 for a 7th point. Then the Ancestry bonus (+4 cap at level 1). Same total (+6) and peak as the old array, which stays legal. The sheet stores `ancestryBonus`. Calling and Background skill ranks go on for you; skills stay locked until a Background is chosen. Guided steppers (Attributes and skills) stop at the limits; saving is never blocked. | [file](decisions/2026-12-06-attribute-point-buy.md) |
| 12-06 | Fixes the playtest packet needed (VTTER-11) | Core rules **v0.8**, GM guide v0.4. Soot pits are Difficult terrain (no more "Bane on movement"). The Soot King is a Boss for a level 1–2 party, numbers unchanged. Ash Crown blinds every hero beyond Reach unless they see in darkness (Stoneborn, Wildkin night eyes); no "darkvision". A kit gives your Supply die at d8, not "3 Supply". | [file](decisions/2026-12-06-playtest-packet-fixes.md) |
| 12-06 | Allies: an NPC or foe that fights with the heroes (VTTER-139) | Core rules **v0.7**, GM guide v0.3. Friendly or better, asked, and the GM moves it to the Heroes' side. Attached to one hero, it acts on that hero's turn (1 Move, 1 Action) and adds no turn. That hero's player controls it and rolls with each DC as a bonus of DC − 10 (attack, dodge, Will). One per hero, one attack a round, no Dread abilities, no Momentum from its Strong successes; out at 0 Grit, no Wounds. | [file](decisions/2026-12-06-allies.md) |
| 12-06 | A hero's live state during a Game (VTTER-158) | Current Grit, Ember, Wounds, conditions, Down and the Supply die are the Game's table state, keyed by hero and never stored on the hero record. They start from the sheet at maximum. The owner and GM set values directly, the engine changes them through rules, and nobody else can. A hero in two Games has two states, and a swapped-out hero keeps its own. When the GM ends the adventure, the API writes Wounds, Supply, a spent Oath and death back as changes; Grit and Ember go back to maximum. | [file](decisions/2026-12-06-hero-live-state.md) |
| 12-04 | Dice pools, hex facing, and the table engine (VTTER-133) | No game's rules change. New: a `pool` Property, `roll … into`, `keep: all`, `.again`, a pool economy paid `atLeast` a face, `ask` for a number, an action `each` row of a table Property, map functions `distance`, `arc`, `sees`, `terrain`, movement `hex-facing`, `removedWhen`, turn and round events, `firstSide`. The app's table engine refuses what it hasn't built. Fissionbreak 0.1.0 is published, its numbers in `data/fissionbreak.json`. §10's battle tables aren't reproduced (open question). | [file](decisions/2026-12-04-dice-pools-and-hex-facing.md) |
| 12-03 | Shared definitions, named checks and live instances (VTTER-132) | Each labeled game defines once what its rules read (`labels/shared/`), copied into a version on publish. Derived stats are creature formula Properties (`actor.spellDc`). Checks carry `traits` and a `resolution`; `trait:<name>` matches them. Areas, weapons, hazards and items are tables; clocks and item uses are live instances, campaign state. Unresolved names, unstarted effects and unread Properties are errors; `readBy` only in third-party labels, stale fails. Our own shared numbers point at `/data`. No game's rules change. | [file](decisions/2026-12-03-shared-definitions.md) |
| 12-03 | GameSet versions: editions, patches and patch notes (VTTER-132) | Versions are `edition.patch`, one locked file each, never changed. A campaign always runs its edition's latest patch from its next session, no opt-out. A patch adds and fixes but never removes, renames, retypes or narrows, and a new Property needs a default. Player-facing notes, `about` each change from `.1` on. Only the latest patch is held to the current schema; a retired edition is exempt. Editions share no definitions. Material ids are never removed. | [file](decisions/2026-12-03-gameset-versions.md) |
| 12-03 | The GameSet schema, checked in CI (VTTER-132) | A version file is whole (no `uses`). New settings `turnOrder: alternate-entities` and `dice: server \| device`. The checker refuses missing rows, tables, effects and events, wrong types, unreadable formulas, self-applying effects and bad materials. Every name must resolve. Event loops need an approval with why. The loader imports the checker. | [file](decisions/2026-12-03-gameset-schema.md) |
| 12-03 | Groups: a crew or party that holds its own Properties (VTTER-132) | A **Group** is a named set of Entities with its own PropertyTable; it never acts. A GameSet declares its group types (Blades: `crew`). Membership is a `reference` Property named after the type, so at most one group of each type, read as `crew.coin`. `target: "group:<type>"` writes once to the group; `side` still reaches each member. `game` keeps game-wide state (Momentum, Dread, clocks). A Group is not a Side: no control, no vision. It belongs to its Game. No game's rules change. | [file](decisions/2026-12-03-groups.md) |
| 12-03 | Death rolls, stabilizing and the Last Stand (VTTER-131) | Core rules **v0.6**. A death roll is a Spirit Test, so Spirit Wounds give it a Bane. Stabilizing is a DC 12 Wits + Medicine Test costing the ally's Action. A stable hero stays Down until the battle ends or someone heals them, then gets up. The Last Stand's turn has three Actions plus your Fast action and Move. | [file](decisions/2026-12-03-death-rolls-and-last-stand.md) |
| 12-03 | GameSet effect rules: events, stacking, pausing and undo (VTTER-131) | Eight basic actions; granting a feature is `apply feature`. Limits 200 steps, 100 dice. Our own formula parser, plus `ceil`. Every roll fires `rolled:<check>` before it is used, so a rule can change it. `changed` fires once per Entity and Property. Stacking is per Property; `set`, `add`, then limits. Pauses never time out; the GM or Host answers. With no GM, you undo only your own latest action, or else every other Side agrees. New Property types `boolean` and `reference`. No game's rules change. | [file](decisions/2026-12-03-gameset-effect-rules.md) |
| 12-03 | A Fast action, and what talents and items cost (VTTER-149) | Core rules **v0.5**. Each turn adds a **Fast action** (your turn only); an Action can be traded for a second one. Items cost a Fast action, Deep minerals included. A talent costs your Fast action, or your **Action** if it attacks or harms a foe (Taunt, Mockery, Sanctuary, Volley); Reactions are unchanged. Battle Trance: Fast + 2 Ember, +1 Action to the end of the round. Stunned also takes the Fast action. | [file](decisions/2026-12-03-fast-action-and-talent-costs.md) |
| 11-29 | Materials, and maps belong to a GameSet (VTTER-127) | A map is made for one GameSet and takes its properties from it. Enclosures, Routes, Portals and Static Objects have a picked material (default from the type); a Surface's follows its type, Entities have none; the app ships looks, the GameSet says what it does. Later wins: material, type, object. The top ground hides materials under it (a road over ice isn't icy); fire and steam don't. | [file](decisions/2026-11-29-materials-and-gameset-maps.md) |
| 11-29 | Environment space is now Surface (VTTER-127) | The map kind Environment space is called **Surface** everywhere people read it. The stored kind id stays `space`, so saved maps are unchanged. | [file](decisions/2026-11-29-environment-space-is-surface.md) |
| 11-29 | Universal GameSets, and Fissionbreak (VTTER-130) | See the scope lock above. Adventure and Scenario are different objects. A Side is a Property of an Entity, not an object. Only we make GameSets, and they are only PropertyTables, effects included. Battles use server-rolled dice. Emberreach's rules are unchanged. Fissionbreak v0.1 is provisional. Nothing is built. | [file](decisions/2026-11-29-universal-gamesets.md) |
| 11-27 | Traps and a starting open or closed state (VTTER-129) | Five trap Static Objects bring `hazard` + `hidden` defaults (fire with VTTER-110). Starts open goes only on things that open; it changes sight (open door stops blocking it, bars never block it) and the drawing, never movement. A player never receives a Hidden object. | [file](decisions/2026-11-27-traps-and-open-state.md) |
| 11-27 | Maps drawn as art (VTTER-119) | Hexes are the invisible rules layer; each object is drawn as one smooth, textured shape. Textures are generated in code per type id, decoration is seeded and never stored, and the grid shows while painting or on demand. | [file](decisions/2026-11-27-maps-drawn-as-art.md) |
| 11-27 | Find a player by display name (VTTER-108) | Opt-in, off by default. Whole-name match only, never a prefix. A result is a display name and player ID, nothing else. At most 10 matches, 12 searches a minute. | [file](decisions/2026-11-27-find-players-by-name.md) |
| 11-27 | Maps ship before chapters (VTTER-74) | Maps are made, generated, saved and deleted on their own; the chapter link and the Game map route come with VTTER-75. 3 maps per author. A player's view drops GM-only objects (and what sits on them), Entities and notes. Doors let you through walls; windows don't. | [file](decisions/2026-11-27-maps-before-chapters.md) |
| 11-26 | Friends show when they are online (VTTER-73) | Heartbeat every 25 s from any page (a Game page also names its Game), online for 70 s. Mutual friends only, never a pending request. A friend's Game is named only if you are at that table too. | [file](decisions/2026-11-26-friends-online.md) |
| 11-26 | Layered map object model (VTTER-86) | Six object kinds, properties flow down `on`, one DynamoDB item per map (350 KB, 500 objects). The API filters GM-only objects, never the client. | [file](decisions/2026-11-26-layered-map-object-model.md) |
| 11-26 | Fog of war in scope (VTTER-86) | See the scope lock above. | [file](decisions/2026-11-26-fog-of-war.md) |
| 11-26 | Terrain: Difficult and Impassable (VTTER-86) | Entering Difficult costs 2 zones, capped at 2 when stacked. Impassable can't be entered. 1 hex = 1 zone. `movement` in `data/core.json`. Core rules v0.4. | [file](decisions/2026-11-26-terrain.md) |
| 11-26 | Enemies, NPCs and libraries in an adventure | An adventure has `enemies` and `npcs` lists that scenes point at by id. Libraries are `data/bestiary.json` and `data/npc-library.json`, copied in on add. | [file](decisions/2026-11-26-enemies-npcs-library.md) |
| 11-26 | Chat between friends (VTTER-109) | Friends only, plain text, 1000 chars, 90 days, polled, no push. One 404 for every refusal. Not a chat platform. | [file](decisions/2026-11-26-chat-between-friends.md) |
| 11-26 | Half-damage hits at 0 Grit (VTTER-48) | Every hit that deals damage at 0 Grit is a Wound, including half damage. Half rounds down, so 0 damage is no Wound. | [file](decisions/2026-11-26-half-damage-wound.md) |
| 11-26 | Forge Lance wording (VTTER-49) | Effect is "3d8 fire damage". No "ignores armor": no rule gives damage reduction. | [file](decisions/2026-11-26-forge-lance-wording.md) |
| 11-26 | Friends list and sharing adventures (VTTER-73) | Mutual, needs acceptance. Adventure visibility `friends` is live, `public` stays refused. Access needs both sides accepted. Caps are in `data/friends.json`. | [file](decisions/2026-11-26-friends-list-and-sharing.md) |
| 11-26 | The Kilnheart, a seventh Calling (VTTER-105) | Grit 9 + 4/level, Ember 2 + Might. Crucible swallows one of eight minerals (four Veins, one held at a time). Two Deep minerals are GM treasure. Core rules v0.3. | [file](decisions/2026-11-26-kilnheart.md) |
| 11-25 | Table named for the game (VTTER-94) | The DynamoDB table is `vtter-game`. The CDK construct id stays `Characters`. Never rename a construct id: it replaces the table. | [file](decisions/2026-11-25-table-naming.md) |
| 11-25 | Public Games and unique names (VTTER-76) | Game names are unique per GM (case and spacing fold). Listing is a second opt-in after public. One shared sparse `gsi1` index. | [file](decisions/2026-11-25-public-games-unique-names.md) |
| 11-25 | Player IDs grow to 6 characters (VTTER-82) | New IDs are 6 characters. The 5-character IDs stay valid for ever. Both are accepted, nothing longer. | [file](decisions/2026-11-25-player-ids-six-characters.md) |
| 11-24 | The 3D dice tray (VTTER-79) | A free dice roller tab on the Test roller. Results are read from the resting dice. At most 20 physical dice. No rules applied. | [file](decisions/2026-11-24-3d-dice-tray.md) |
| 11-24 | The character sheet UI (VTTER-47) | View and guided Edit. Derived numbers are shown, not stored. The guide warns and never blocks. Calling data lives in `data/creation.json`. | [file](decisions/2026-11-24-character-sheet-ui.md) |
| 11-23 | A hero in a Game (VTTER-77) | Each member brings one hero, as a reference not a copy. The party warning counts heroes. | [file](decisions/2026-11-23-hero-in-a-game.md) |
| 11-22 | Adventures, Games and party size (VTTER-71) | Everyone writes adventures, private until shared. The Game Master switch gates sharing, not authoring. Built-ins play solo or with a GM. Player ID is public. | [file](decisions/2026-11-22-adventures-games-party-size.md) |
| 11-22 | Games: the table people play from (VTTER-72) | A Game is one GM (or none for solo), players and one adventure; private or public. Only a GM invites or removes. 20 people per Game is an abuse limit. | [file](decisions/2026-11-22-games.md) |
