# Design Decisions Log

Locked decisions. Agents: don't contradict these without the user's approval. This file is loaded into every
session, so it holds only the rules most tasks need, plus a one-line digest of every other decision. **Each full
entry (Decision, Why, Affects) is its own file in [decisions/](decisions/).** Open the file when you work in that
area, and before you change anything its digest touches.

**Adding a decision:** write `docs/decisions/YYYY-MM-DD-slug.md` (format below) and add its row at the top of the
table, in the same change as the affected rules files. Newest first. Keep the row to **one sentence, about 150 characters**: what an
agent must not contradict. The numbers, limits and reasons go in the entry, not here.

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
Under #7, Heat is no longer a shared pool: each hero holds their own chips, and the GM's chips are Dread
([chips are Heat](decisions/2026-12-14-chips-are-heat.md), [Dread is chips](decisions/2026-12-22-dread-is-chips.md)). Since v0.49 **Heat** is how many chips the players hold together
([chips by colour](decisions/2026-12-29-chips-by-colour.md)).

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

**Changed 2026-12-14 (v0.31):** #3 is replaced. Heat became personal **chips** that carry over, capped at 5 + level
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

| Date | Decision (ticket), linked to its entry | Locked rule in one line |
|---|---|---|
| 12-31 | [Each map has a unit and a scale (VTTER-273)](decisions/2026-12-31-map-scale.md) | Both come from the GameSet's `units`; an older map reads in the first. A new unit keeps things' real size. Fights still count hexes. |
| 12-30 | [A turn starts with its card (VTTER-376)](decisions/2026-12-30-turns-start-with-their-card.md) | Playing a card starts its turn, with no Start button. Someone picks who goes first only where several act on one card. A sleeved card can interrupt a turn under way. |
| 12-29 | [Who an action is aimed at is picked on the map (VTTER-375)](decisions/2026-12-29-pick-on-the-map.md) | With a map up you tap a token in range. Only fighters with no token there are listed, folded away. On a small screen nothing lies over the map meanwhile. |
| 12-29 | [One bar for a turn, and chips the dice decide (VTTER-374)](decisions/2026-12-29-one-turn-bar.md) | Players never set their own Grit, Ember, Wounds or chips. What a chip does is on the chip, with no take-backs. Turn, cards and chips share one bar, with a red End turn. |
| 12-29 | [Taunt reaches Near, and the crew agrees (VTTER-374)](decisions/2026-12-29-taunt-reaches-near.md) | Core rules v0.51. Taunt takes in every foe within Near, for the same cost. A crew all in needs every player's yes before any chip is taken. |
| 12-29 | [People is a button on the stage (VTTER-373)](decisions/2026-12-29-people-button.md) | For everyone, whatever the stage shows. It opens the portraits over the table and never changes the side panel. There is no People tab. |
| 12-29 | [Sturdier Bosses (VTTER-371)](decisions/2026-12-29-sturdier-bosses.md) | Core rules v0.50. A Boss takes half damage until its counter is used; only an all in gets past that. One attack a turn; Grit is set per hero. |
| 12-29 | [Chips drawn blind and used by colour (VTTER-369)](decisions/2026-12-29-chips-by-colour.md) | Core rules v0.49. Every chip is drawn blind, none for a Wound. Colour says what it does, never a price in points. One chip a roll. Heat is how many chips the players hold. |
| 12-28 | [Earning a foe's counter (VTTER-370)](decisions/2026-12-28-earning-a-counter.md) | Core rules v0.48. 3 party clues, earned by Study, the story or the fight, never by a chip. A counter and its clues are the GM's alone until shown. The word is counter, for foes and Sparks. |
| 12-28 | [Walls that stay on the map (VTTER-372)](decisions/2026-12-28-walls-that-stay.md) | Core rules v0.47. A wall is a row of hexes that lasts some rounds or the scene; everyone sees it. It holds back moves only, and never refuses the GM. It isn't in the saved map. |
| 12-28 | [Cones, and distances in feet (VTTER-372)](decisions/2026-12-28-cones-and-feet.md) | Core rules v0.46. A hex is 5 ft. Sizes are kept in the GameSet's measure, never in hexes. Lines and cones start at the token. An area shows its hexes before it is set down. |
| 12-28 | [The step limit counts for each target (VTTER-359)](decisions/2026-12-28-steps-for-each-target.md) | An action aimed at many may take 200 steps for each target, and 200 before and after them. Any other still has 200 in all. |
| 12-28 | [Foes play with open hands (VTTER-360)](decisions/2026-12-28-foes-open-hands.md) | Core rules v0.45. Every hand is face up to the whole table; only a sleeved card is hidden. Foe groups can't pass cards. |
| 12-28 | [Combat runs itself (VTTER-360)](decisions/2026-12-28-combat-runs-itself.md) | Rounds and fights end by themselves, or when the GM says. Each player's hand is rolled for or drawn for them. Foes' cards are open; a sleeved one never is. All of it is the GameSet's. |
| 12-28 | [What a Spark does in a fight (VTTER-359)](decisions/2026-12-28-sparks-in-a-fight.md) | Every Spark's Tricks, Techniques and Ignited Feats run in a fight; what only the story can settle is a note. A rule that moves a token asks where on the map. Read the Room tells its player a word, never a number. |
| 12-28 | [What only a Game changes (VTTER-358)](decisions/2026-12-28-the-game-keeps-grit.md) | A GameSet names the fields its Games keep (`kept`), such as Grit, Ember and failed death rolls. The sheet never edits one: away from a Game it reads as its maximum, or a set number. |
| 12-28 | [Equipment, and attacks worked out from it (VTTER-357)](decisions/2026-12-28-equipment-and-attacks.md) | An attack remembers the item and grip it came from, and its numbers are worked out, never stored. A typed number wins, with a warning. Old attacks change only when asked. |
| 12-27 | [Adding to a fight under way (VTTER-353)](decisions/2026-12-27-add-to-a-fight.md) | The GM adds anyone from the turn bar, shown as they join. When they first act is the GameSet's; the turn being taken never changes. Players learn only that someone joined. |
| 12-27 | [Everything an Action can do, and a foe's Fast action (VTTER-354)](decisions/2026-12-27-what-an-action-can-do.md) | Tapping what is left lists all it can go on, and what can't be done with a reason in the GameSet's words. A foe has a Fast action, never an attack. Its Move reminds, never limits. |
| 12-27 | [A People tab, and NPCs who stay met (VTTER-350)](decisions/2026-12-27-people-tab.md) | *A button since 12-29.* Foes, characters and NPCs you may see, each opening large. A shown NPC stays met until hidden or the adventure ends; never say they are in a new scene before the GM does. |
| 12-27 | [Starting a fight with one button (VTTER-352)](decisions/2026-12-27-start-combat.md) | One press starts it with the scene's enemies and shows them. With none, the GM picks tokens on the map, unseen by players. One marked GM only never joins by itself. |
| 12-27 | [A check called with one button (VTTER-347)](decisions/2026-12-27-call-a-check.md) | The GM calls from the stage. *Roll for me* is each player's own choice, rolled by the API with the call, once, and told to nobody. It asks if the skill is theirs to pick or they are away. |
| 12-27 | [Undoing in a fight (VTTER-337)](decisions/2026-12-27-undo-in-a-fight.md) | The GM alone takes back the last action, whole, up to 20 back; the button names it. What is kept for it is never sent. There is no redo, and none outside a fight. |
| 12-27 | [Reporting a problem (VTTER-336)](decisions/2026-12-27-problem-reports.md) | In the user menu, over any signed-in page. A report holds the page's address and nothing on it, and no private id. No API route returns one; owners read them with a script. |
| 12-26 | [The grid stays on when you want it (VTTER-346)](decisions/2026-12-26-grid-button.md) | A Grid button by the zoom buttons, each person's own and kept on the device; off until pressed. The grid is drawn from the map's size alone, never from what is on it. *Drawn over walls since 12-29.* |
| 12-26 | [Doors in play (VTTER-209)](decisions/2026-12-26-doors-in-play.md) | Opening is free; a lock takes an Action (in a fight) and a Test, and anyone may retry. A door nobody has found is never sent. The saved map never changes. |
| 12-26 | [Exporting a story (VTTER-324)](decisions/2026-12-26-export-a-story.md) | Only its author exports a Mythos, Saga or adventure, from its editor. The app lists what goes in and warns of GM secrets first; nothing is left out unsaid. |
| 12-26 | [The package file (VTTER-323)](decisions/2026-12-26-package-file.md) | A GameSet or a story travels as one ZIP, written, read and checked by one module. Nothing of an account goes in, and nothing in one ever runs. |
| 12-26 | [The rulebook over the table and the sheet (VTTER-316)](decisions/2026-12-26-rules-over-the-page.md) | A Rules button opens the page's own GameSet's rulebook over it, and nothing under it reloads. A sheet's help links name a section of that rulebook, never a web address. |
| 12-25 | [Everyone at the table, as portraits (VTTER-348)](decisions/2026-12-25-portraits-at-the-table.md) | The GM first, dimmed while away, then each character whose player is here. Every GM has one emblem. The row covers nothing, and each device can hide it. |
| 12-25 | [Your dice live on the stage (VTTER-345)](decisions/2026-12-25-dice-on-the-stage.md) | A tray along the bottom of the stage, for every member at any time; the Dice tab has only settings. What you pick is yours to see until thrown. The map works around it. |
| 12-25 | [Ten rule gaps closed (VTTER-314)](decisions/2026-12-25-ten-rule-gaps.md) | One death roll a round. Casters gain a talent and a spell each level. A player rolls a foe's Tests. Hide is a Stealth Test. A natural 20 doubles a spell's damage. |
| 12-25 | [One side panel, with its tabs at the top right (VTTER-344)](decisions/2026-12-25-side-panel-tabs.md) | At the table one panel shows at a time, at full height: Sheet, Dice, Chat, Table, and GM for the GM alone. The sheet and the chat are never on screen together. |
| 12-24 | [Switch games from the top left (VTTER-343)](decisions/2026-12-24-switch-games.md) | The picked game decides what each section shows, and never changes or hides a thing for good. A GameSet offers itself (`offered`); with one offered there is no menu. |
| 12-24 | [Friends and their chats on one page (VTTER-342)](decisions/2026-12-24-friends-page.md) | The list carries each chat's last message and unread count, for mutual friends only. A chat is read only when you open it. The text is never copied off its message. |
| 12-24 | [Roll results in words, the DC a Game setting (VTTER-333)](decisions/2026-12-24-roll-results.md) | Everyone reads a roll's result word first. Players are sent its target only if the Game's setting was on when it was rolled. A secret check shows only the total. |
| 12-24 | [The Sagas tab, and a Mythos as a page (VTTER-319)](decisions/2026-12-24-sagas-tab.md) | Every Saga is listed once, under its Mythos, in none, or under one that was deleted. A Mythos opens as a page of its Sagas, entries and maps; its author alone sees it. |
| 12-24 | [Home leads with the Game being played (VTTER-320, VTTER-317)](decisions/2026-12-24-home.md) | A running Game is one tap away at the top. Someone with nothing gets every way in. A built-in adventure's `poster` is public; each part of Home fails alone. |
| 12-24 | [The Library (VTTER-349)](decisions/2026-12-24-library.md) | It shows one GameSet's books, never another's. Anyone may open the GM guide, after a spoiler warning; no book holds an adventure. `books.json` lists them, and the text is never copied. |
| 12-24 | [The rulebook in the app (VTTER-315)](decisions/2026-12-24-rulebook-in-the-app.md) | Anyone may read it, signed out too. It is built from `rules/` on each deploy, never copied; the GameSet's `rulebook.json` says what players don't get. |
| 12-24 | [The Mythos tab lists each Mythos with its Sagas (VTTER-341)](decisions/2026-12-24-mythos-tab.md) | Links are still stored only on the Saga and the map. A friend sees only the Sagas and adventures that friend shared, and no sign of the rest. |
| 12-24 | [Maps have their own tab, by Mythos (VTTER-340)](decisions/2026-12-24-maps-tab.md) | The menu is Home, Characters, Adventures, Maps, Friends, with the Library after Maps (VTTER-349). A map may name one of its author's Mythoi; players are never sent it. |
| 12-23 | [The front page scrolls through a scene (VTTER-321)](decisions/2026-12-23-front-page-dive.md) | The GameSet picks the landing page's scene and words; without one it is the plain page. The words never wait for the scene, sound is off until asked for, and it has a size budget. |
| 12-23 | [The eight provisional Sparks written in full (VTTER-187)](decisions/2026-12-23-sparks-in-full.md) | Each keeps its shipped Trick word for word. A Trick may be a Reaction, using your one Reaction. Proficiency adds to Spark Tests. The point budget is design-time only. Amended: going Down is Wound slots, not 0 Grit. |
| 12-23 | [The Sheet and Table tabs, decluttered (VTTER-312)](decisions/2026-12-23-decluttered-tabs.md) | The Table tab names each one once and folds the rest. What folds on the docked sheet is the GameSet's (`fold` in `play`), and what applies still shows. |
| 12-23 | [Turns end when they are spent (VTTER-310, 311, 307)](decisions/2026-12-23-turns-end-when-spent.md) | A turn ends by itself once nothing it has can be used; what is left can be skipped. A player's token move is their Move. What a turn spends is the GameSet's. *End turn button since 12-29.* |
| 12-23 | [Campaign framework: travel, downtime, hearth-town (VTTER-24)](decisions/2026-12-23-campaign-framework.md) | Travel is a point-crawl: one Travel Test per leg at the party's pace. Downtime is one activity per hero per week. The hearth-town's Upgrades cost silver. The app stores none of it. |
| 12-23 | [Pinning Shot lasts through the foe's next turn (VTTER-313)](decisions/2026-12-23-pinning-shot.md) | A foe hit by *Pinning Shot* has Speed 0 until the end of its next turn, so it can't move on it. |
| 12-23 | [Enemies added to and taken off the staged map (VTTER-305)](decisions/2026-12-23-enemies-on-the-staged-map.md) | The GM adds and removes enemies in this Game only; the saved map never changes. A new one is hidden, and joins a fight only when the GM brings it in. |
| 12-23 | [Attacks keep to their range on the map (VTTER-240)](decisions/2026-12-23-attacks-keep-their-range.md) | On a map nobody attacks out of range, the GM included; an unknown range is allowed. A foe's attack reaches Reach unless its block says otherwise. |
| 12-23 | [Defeated fighters on the map (VTTER-306)](decisions/2026-12-23-defeated-on-the-map.md) | A fighter out of play is marked on its own token, by the GameSet's own rule and word, and its hex is free. A player never learns of one whose token isn't shown. |
| 12-23 | [Players' tokens stay on the map (VTTER-304)](decisions/2026-12-23-players-stay-on-the-map.md) | A player can't enter a hex with nothing drawn on it, if the GameSet says so (`enterBlank`). The GM moves any token anywhere on the map. |
| 12-23 | [Everyone's cards and chips (VTTER-264)](decisions/2026-12-23-everyones-cards.md) | Others shows what everyone holds, by each member's own choice. A sleeved card's face goes to its holder alone, not even to the GM for a player's. |
| 12-23 | [The turn bar (VTTER-262)](decisions/2026-12-23-turn-bar.md) | The API sends the order of turns and which token each fighter is, never one the GM hasn't shown. A hidden card is face down; a sleeved one is never listed. |
| 12-23 | [The docked character sheet (VTTER-261)](decisions/2026-12-23-docked-play-sheet.md) | Anyone's character opens in one drawer, laid out by the GameSet's `play` layout, with its live values. What `play` names is public to the table, so no private field. |
| 12-23 | [The GM panel, the party and the players' view (VTTER-233)](decisions/2026-12-23-gm-panel-and-party.md) | The GM's own controls are in the GM panel. Anyone at a table may read its characters' sheets, but a private field is its player's alone, not the GM's. |
| 12-23 | [An adventure's own prompts (VTTER-231)](decisions/2026-12-23-adventure-prompts.md) | An adventure's file holds rules shown when they matter. The GM's alone unless written for players; a prompt never rolls or changes anything. |
| 12-23 | [Running an adventure scene by scene (VTTER-156)](decisions/2026-12-23-running-scenes.md) | The GM goes to any scene or improvises one; nothing refuses it. Ending a scene ends what lasted it and moves a track once. Players see only the stage. |
| 12-22 | [Sessions, and a table locked while paused (VTTER-230)](decisions/2026-12-22-sessions-and-pausing.md) | Between sessions players look, chat and throw dice but change nothing, and a fight waits. Only the GM starts, pauses, resumes, ends and picks what is next. |
| 12-22 | [Built-in maps (VTTER-225)](decisions/2026-12-22-built-in-maps.md) | Files in `data/maps/`, served only by the API. One is staged only with a scene that uses it. Copying it counts against the cap; no route sends it whole to look at. |
| 12-22 | [Scene images and slide decks (VTTER-223)](decisions/2026-12-22-scene-images.md) | A scene's image waits on the stage until the GM shows it. A player gets a link only to the one shown now, and never learns that one waits or how many there are. |
| 12-22 | [Free throws, and dice thrown by hand (VTTER-266, VTTER-301)](decisions/2026-12-22-dice-thrown-by-hand.md) | Any member may throw dice freely; it is logged and changes nothing. A fling changes how dice tumble, never what they show: the API rolls. |
| 12-22 | [Players see the stage, never the scene (VTTER-221)](decisions/2026-12-22-players-see-the-stage.md) | A player is never sent a scene's title or read-aloud text; the GM reads it out. Moving scene shows them only what is on the stage. A solo player reads the text. |
| 12-22 | [Shared dice on the stage (VTTER-234)](decisions/2026-12-22-shared-dice.md) | A roll's result is fixed in the API, then every member who may see it watches dice land on it. A GM's roll shows only to the GM until they show the table. |
| 12-22 | [Portraits for NPCs and foes (VTTER-224)](decisions/2026-12-22-npc-and-foe-portraits.md) | A player gets a portrait only while its token, fighter or scene NPC is shown to them, or once met (*12-27, VTTER-350*). The image's address is a one-way code, never an id. |
| 12-22 | [Starting Dread counts characters (VTTER-230)](decisions/2026-12-22-dread-counts-characters.md) | The GM draws once an adventure, by the number of characters (*two for each since 12-29*). A player with no character doesn't count. |
| 12-22 | [An audio property on map layers (VTTER-290)](decisions/2026-12-22-audio-property.md) | A property's value type can be `audio`, an https link. The author plays it in the editor; the API never sends it to a player yet. |
| 12-22 | [Many drawn shapes on one map layer (VTTER-269)](decisions/2026-12-22-many-shapes-per-layer.md) | A layer is one map object. Everything drawn joins the current layer until another is added; overlaps draw as one. ≤ 256 points a layer. |
| 12-22 | [Rolling an attack from the sheet (VTTER-89)](decisions/2026-12-22-roll-from-the-sheet.md) | On the sheet page a roll is practice and changes nothing. The sheet's own numbers win over the rules', with a warning. The table sees degree and damage only. |
| 12-22 | [Dread is real chips, and the crew all in (VTTER-281)](decisions/2026-12-22-dread-is-chips.md) | The GM's chips come from the players' bag, and everyone sees them. One chip pays for one thing by colour; two never add up. The crew goes all in once an adventure. |
| 12-22 | [The GM gambles a chip by its colour (VTTER-280)](decisions/2026-12-22-gm-gambles-by-colour.md) | Costs that very Dread chip: white explodes, red is a critical, blue is spent to turn a miss into a hit. A dodge wins that white or red chip. *12-29: kept only on a natural 20.* |
| 12-21 | [The table screen (VTTER-259)](decisions/2026-12-21-table-screen.md) | The stage fills the screen, with one panel beside it on a computer (*amended 12-25, VTTER-344*) and over it on a phone. A piece shows only if the GameSet has it. Members and Delete Game are in Game settings. |
| 12-20 | [The combo example doubles its critical (VTTER-218)](decisions/2026-12-20-combo-example-doubles.md) | Critical doubling applies to combos: §6.14's finisher hit averages about 66, not 35. |
| 12-20 | [One creature per hex (VTTER-258)](decisions/2026-12-20-one-creature-per-hex.md) | On a hex map one creature fits a hex; pass through allies, not foes. Reach 1 hex, Near 2, Far 3–4, Extreme 5–7. Zones are unchanged without a map. |
| 12-19 | [Tokens on the stage map (VTTER-112)](decisions/2026-12-19-tokens-on-the-map.md) | Characters and Entities are tokens at live positions. Foes and NPCs stay hidden from players until the GM shows them. A player moves only their own. |
| 12-19 | [Chips in the app (VTTER-217)](decisions/2026-12-19-chips-in-the-app.md) | Chips carry over in the record's `carried`, set only by the write-back. Outside a fight, what a chip buys is marked by hand. *Amended 12-29 (VTTER-374).* |
| 12-19 | [A slow foe's cards are played last (VTTER-184)](decisions/2026-12-19-slow-foes-play-last.md) | The Barnacle Hulk's cards are always played after every other card, so it never interrupts. |
| 12-19 | [A longbow is a bow; the weapon table in `/data` (VTTER-178)](decisions/2026-12-19-longbow-and-weapon-table.md) | A longbow or shortbow uses the Bow row (d8, Grace, far). *Amended 12-28 (VTTER-357):* §7.1 is in Emberreach's `equipment.json`. |
| 12-19 | [Characters, not heroes, in code, the API and the app (VTTER-253)](decisions/2026-12-19-characters-not-heroes.md) | A character is a sheet; a player is a person in a Game who isn't the GM. Only stored names keep `hero`, with no migration. |
| 12-19 | [Each GameSet has its own map types; Fissionbreak's first ones (VTTER-141)](decisions/2026-12-19-gameset-map-vocabulary.md) | Map types live in `data/gamesets/<id>/map.json`. A type is retired, never removed. An unknown type never reaches a player. A map plays only in its own GameSet. |
| 12-18 | [GameSets, not code (VTTER-249)](decisions/2026-12-18-gamesets-not-code.md) | **Locked.** No game's rules, stats, names or numbers in code; another GameSet must run with no code change. The guard's allow-list only shrinks. |
| 12-18 | [Scenes for play, and the stage (VTTER-222)](decisions/2026-12-18-scenes-for-play.md) | A scene holds read-aloud text, GM notes, checks, rewards, foes and one stage item. Only the GM moves the stage; players get `playerViewOfMap`. |
| 12-18 | [Foe Attributes, Boss phases, rivals and swarms (VTTER-180)](decisions/2026-12-18-foe-attributes-bosses-rivals-swarms.md) | Foes and NPCs have six Attributes within tier caps. A Boss changes phase at half Grit; a rival escapes its first 0 Grit; a swarm is one creature. |
| 12-18 | [A hero who has left play (VTTER-159)](decisions/2026-12-18-hero-left-play.md) | `leftPlay` marks a character out of play, with the GameSet's own causes. Only the write-back sets it; the owner may clear it. |
| 12-18 | [Mythos: the world a Saga takes place in (VTTER-239)](decisions/2026-12-18-mythos.md) | A Mythos is the place, a Saga what happens there. Prose entries only, no rules. The API strips GM notes for everyone but the author. |
| 12-18 | [Sagas: an ordered series of adventures (VTTER-236)](decisions/2026-12-18-sagas.md) | A Saga is an ordered list of references to adventures (≤ 20), never copies. There is no Campaign object. Sharing it doesn't share its adventures. |
| 12-16 | [The live shared table (VTTER-87)](decisions/2026-12-16-live-shared-table.md) | Every member sees the same live state within a second. The WebSocket only nudges; pages read their own view over REST. A stale change is refused. |
| 12-15 | [Players roll checks blind (VTTER-228)](decisions/2026-12-15-hidden-checks.md) | A player never learns a check's purpose or difficulty's name. *Amended 12-24 (VTTER-333):* they read the degree, and the DC only by the Game's setting. |
| 12-15 | [A Game moves on to the next adventure (VTTER-230)](decisions/2026-12-15-game-moves-on.md) | One adventure at a time; when it ends, the GM picks the next. Members, characters, settings and the log carry over; adventure state starts fresh. |
| 12-15 | [Table chat for every member of a Game (VTTER-88)](decisions/2026-12-15-game-table-chat.md) | One thread per Game, members only, plain text, 1000 characters. The GM can hide a message. No voice or video. |
| 12-15 | [Map objects drawn from stored shapes (VTTER-216)](decisions/2026-12-15-stored-map-shapes.md) | An object may store the shapes it is drawn as. The hexes in `at` stay the rules layer, worked out from the shape; fog and sight follow hexes. |
| 12-15 | [The Dungeon generator grows from its rooms (VTTER-213)](decisions/2026-12-15-dungeon-layout.md) | Boss room at one end, entrance at the other, a trunk of Halls between. The entry has the room counts, sizes and hallway rules. |
| 12-15 | [How doors are drawn (VTTER-208)](decisions/2026-12-15-door-look.md) | A door is a light panel above the walls, a double door two panels, a locked door has a keyhole. Looks only. |
| 12-15 | [Map editor refinements (VTTER-207)](decisions/2026-12-15-map-editor-refinements.md) | A shut door blocks movement. Locks, linked portals, hazards, patrol Routes and stat-less Wildlife. Variants are looks only. |
| 12-15 | [Every foe acts once a round; a cheaper Hard budget (VTTER-202)](decisions/2026-12-15-foe-groups-act-once.md) | Every foe acts exactly once a round; a group's extra cards buy bonus attacks. A Hard encounter costs budget × 1.25. |
| 12-15 | [The Pocketwarden's numbers and *Inside Out* (VTTER-202)](decisions/2026-12-15-pocketwarden-inside-out.md) | Phase 2 *Inside Out* at half Grit, with a shown big attack once a round. *Grit, damage and attacks amended 12-29 (VTTER-371).* |
| 12-14 | [The Ember deck sets turns (VTTER-204)](decisions/2026-12-14-ember-deck-turns.md) | Cards replace initiative: draw 1 to 3, one card is one whole turn at its rank, and one sleeved card can interrupt. |
| 12-14 | [Face-card combos (VTTER-204)](decisions/2026-12-14-face-card-combos.md) | Two characters holding the same J, Q, K or A play one combo turn, each card adding its suit's effect. Foes combo only with a listed trait. |
| 12-14 | [Chips are Heat (VTTER-204)](decisions/2026-12-14-chips-are-heat.md) | Personal chips, cap 5 + level, that carry over. Dread gambles and All in. *Bets, worth and let it ride replaced 12-29.* |
| 12-14 | [Damage dice and criticals (VTTER-204)](decisions/2026-12-14-dice-damage.md) | Damage dice explode only on a gamble. Every critical doubles damage. A Strong success adds a weapon die. |
| 12-14 | [Two GM styles (VTTER-204)](decisions/2026-12-14-two-gm-styles.md) | Storyteller (the GM rolls nothing) or Dice-rolling, chosen per Game, with identical odds. |
| 12-08 | [The bestiary takes the lore's creatures (VTTER-200)](decisions/2026-12-08-bestiary-renames.md) | Foes carry the lore's names, one broken rule each, and deal no fire damage. Saved foes are translated on read (`data/foe-renames.json`). |
| 12-08 | [Rules v0.30: Soulless, Reach Leaks, the Flamekeepers (VTTER-199)](decisions/2026-12-08-rules-v0-30.md) | Soulless replaces undead. A Reach Leak at 0 Grit is dispersed until a Flamekeeper casts *Seal the Breach*. |
| 12-08 | [The Pocketwarden replaces the Soot King (VTTER-199)](decisions/2026-12-08-the-pocketwarden.md) | Hollis, a Flamekeeper with a broken Oath, pockets the island's heart. Oswin can redeem him. A Drift track counts down. |
| 12-08 | [The Soot King's turns, foe Attributes, the cold heart (VTTER-174)](decisions/2026-12-08-soot-king-turns-and-foe-attributes.md) | A foe's highest Attribute is capped by tier: Minion +1, Standard +2, Elite +3, Boss +4. The Soot King's turn is 1 Move and 2 attacks. |
| 12-08 | [Initiative and Boss turns (VTTER-172)](decisions/2026-12-08-initiative-and-boss-turns.md) | *Replaced 2026-12-14 by the Ember deck.* d20 + Wits initiative, and a Boss turn per two heroes. |
| 12-08 | [Rules v0.28 (VTTER-170)](decisions/2026-12-08-rules-v0-28.md) | Heat, Plunder and Peril, renamed Callings and backgrounds, Sparks, Oathbreaks and Clashes. The rules win over the primer. |
| 12-08 | [Write-back carries v0.28 state (VTTER-172)](decisions/2026-12-08-write-back-v0-28.md) | The end of an adventure also writes back Oathbreaks, Spark stage, Grudge, Bad Blood and loss to chaos. |
| 12-08 | [A ninth basic action, `note` (VTTER-172)](decisions/2026-12-08-note-action.md) | `note` shows the GM text to apply by hand, without pausing. Sparks, spells and talents share one effect format. |
| 12-06 | [Starting Attributes are a point-buy (VTTER-168)](decisions/2026-12-06-attribute-point-buy.md) | 6 points, max +3 on one Attribute before Ancestry, one may drop to −1 for a 7th point. The guide's steppers stop at limits; saving is never blocked. |
| 12-06 | [Fixes the playtest packet needed (VTTER-11)](decisions/2026-12-06-playtest-packet-fixes.md) | Soot pits are Difficult. Ash Crown blinds every hero beyond Reach who can't see in darkness. A kit gives a Supply die at d8. |
| 12-06 | [Allies: an NPC or foe that fights with the heroes (VTTER-139)](decisions/2026-12-06-allies.md) | An ally acts on its hero's turn and adds no turn; that player rolls for it with DC − 10. One per hero, out at 0 Grit. |
| 12-06 | [A hero's live state during a Game (VTTER-158)](decisions/2026-12-06-hero-live-state.md) | Live state belongs to the Game, never the character record. The owner and GM may set it. Ending the adventure writes lasting changes back. *Amended 12-29 (VTTER-374).* |
| 12-04 | [Dice pools, hex facing, and the table engine (VTTER-133)](decisions/2026-12-04-dice-pools-and-hex-facing.md) | New effect pieces: a `pool` Property, `keep: all`, `.again`, `ask`, map functions, `hex-facing`. The table engine refuses what it hasn't built. |
| 12-03 | [Shared definitions, named checks and live instances (VTTER-132)](decisions/2026-12-03-shared-definitions.md) | A game's shared rules are defined once in `labels/shared/` and copied in on publish. Unresolved names and unread Properties are errors. |
| 12-03 | [GameSet versions: editions, patches and patch notes (VTTER-132)](decisions/2026-12-03-gameset-versions.md) | Versions are `edition.patch`, locked once published. A patch never removes, renames, retypes or narrows. Material ids are never removed. |
| 12-03 | [The GameSet schema, checked in CI (VTTER-132)](decisions/2026-12-03-gameset-schema.md) | A version file is whole. The checker refuses anything missing, mistyped or unresolved, and an event loop needs an approval. |
| 12-03 | [Groups: a crew or party that holds its own Properties (VTTER-132)](decisions/2026-12-03-groups.md) | A Group is a named set of Entities with its own Properties. It never acts and is not a Side. `game` holds game-wide state. |
| 12-03 | [Death rolls, stabilizing and the Last Stand (VTTER-131)](decisions/2026-12-03-death-rolls-and-last-stand.md) | A death roll is a Spirit Test. Stabilizing is a DC 12 Wits + Medicine Test for an Action. The Last Stand has three Actions. |
| 12-03 | [GameSet effect rules: events, stacking, pausing and undo (VTTER-131)](decisions/2026-12-03-gameset-effect-rules.md) | Eight basic actions, limits of 200 steps (*for each target since 12-28*) and 100 dice, stacking per Property, pauses that never time out, and rules for undo. |
| 12-03 | [A Fast action, and what talents and items cost (VTTER-149)](decisions/2026-12-03-fast-action-and-talent-costs.md) | Each turn has a Fast action. Items cost it; a talent costs it too, or your Action if it attacks or harms a foe. |
| 11-29 | [Materials, and maps belong to a GameSet (VTTER-127)](decisions/2026-11-29-materials-and-gameset-maps.md) | A map is made for one GameSet. Later wins: material, type, object. The top ground hides the materials under it. |
| 11-29 | [Environment space is now Surface (VTTER-127)](decisions/2026-11-29-environment-space-is-surface.md) | The kind is called Surface everywhere people read it. Its stored id stays `space`. |
| 11-29 | [Universal GameSets, and Fissionbreak (VTTER-130)](decisions/2026-11-29-universal-gamesets.md) | Only we make GameSets, and they are only PropertyTables. An Adventure isn't a Scenario; a Side is a Property. See the scope lock. |
| 11-27 | [Traps and a starting open or closed state (VTTER-129)](decisions/2026-11-27-traps-and-open-state.md) | Traps default to `hazard` + `hidden`. Starts open goes only on things that open. A player never receives a Hidden object. |
| 11-27 | [Maps drawn as art (VTTER-119)](decisions/2026-11-27-maps-drawn-as-art.md) | Hexes are the invisible rules layer. Textures are generated in code per type id, and seeded decoration is never stored. |
| 11-27 | [Find a player by display name (VTTER-108)](decisions/2026-11-27-find-players-by-name.md) | Opt-in, off by default. Whole-name match only, returning a display name and player ID and nothing else. |
| 11-27 | [Maps ship before chapters (VTTER-74)](decisions/2026-11-27-maps-before-chapters.md) | 3 maps per author. A player's view drops GM-only objects (and what sits on them), Entities and notes. |
| 11-26 | [Friends show when they are online (VTTER-73)](decisions/2026-11-26-friends-online.md) | Online for 70 s after a heartbeat, shown to mutual friends only. A friend's Game is named only if you are at that table too. |
| 11-26 | [Layered map object model (VTTER-86)](decisions/2026-11-26-layered-map-object-model.md) | Six object kinds, properties flow down `on`, one DynamoDB item per map. The API filters GM-only objects, never the client. |
| 11-26 | [Fog of war in scope (VTTER-86)](decisions/2026-11-26-fog-of-war.md) | In scope as a GM setting. See the scope lock. |
| 11-26 | [Terrain: Difficult and Impassable (VTTER-86)](decisions/2026-11-26-terrain.md) | Entering Difficult costs 2 zones and never more. Impassable can't be entered. 1 hex = 1 zone. |
| 11-26 | [Enemies, NPCs and libraries in an adventure](decisions/2026-11-26-enemies-npcs-library.md) | An adventure has `enemies` and `npcs` lists that scenes point at by id. Library entries are copied in on add. |
| 11-26 | [Chat between friends (VTTER-109)](decisions/2026-11-26-chat-between-friends.md) | Friends only, plain text, 1000 characters, 90 days, polled. One 404 for every refusal. |
| 11-26 | [Half-damage hits at 0 Grit (VTTER-48)](decisions/2026-11-26-half-damage-wound.md) | Any hit that deals damage at 0 Grit is a Wound, half damage included. Half rounds down, and 0 damage is no Wound. |
| 11-26 | [Forge Lance wording (VTTER-49)](decisions/2026-11-26-forge-lance-wording.md) | The effect is "3d8 fire damage". Nothing "ignores armor", because no rule reduces damage. |
| 11-26 | [Friends list and sharing adventures (VTTER-73)](decisions/2026-11-26-friends-list-and-sharing.md) | Friendship is mutual and accepted. Adventure visibility `friends` is live; `public` stays refused. |
| 11-26 | [The Kilnheart, a seventh Calling (VTTER-105)](decisions/2026-11-26-kilnheart.md) | Grit 9 + 4/level, Ember 2 + Might. Crucible swallows one of eight minerals, one held at a time. |
| 11-25 | [Table named for the game (VTTER-94)](decisions/2026-11-25-table-naming.md) | The table is `vtter-game`; its construct id stays `Characters`. Never rename a construct id: it replaces the table. |
| 11-25 | [Public Games and unique names (VTTER-76)](decisions/2026-11-25-public-games-unique-names.md) | Game names are unique per GM. Listing is a second opt-in after public. One shared sparse `gsi1` index. |
| 11-25 | [Player IDs grow to 6 characters (VTTER-82)](decisions/2026-11-25-player-ids-six-characters.md) | New IDs are 6 characters. The 5-character IDs stay valid for ever. |
| 11-24 | [The 3D dice tray (VTTER-79)](decisions/2026-11-24-3d-dice-tray.md) | Results are read from the resting dice. At most 20 physical dice, with no rules applied. |
| 11-24 | [The character sheet UI (VTTER-47)](decisions/2026-11-24-character-sheet-ui.md) | Derived numbers are shown, never stored. The guide warns and never blocks. |
| 11-23 | [A hero in a Game (VTTER-77)](decisions/2026-11-23-hero-in-a-game.md) | Each member brings one character, as a reference, not a copy. The party warning counts characters. |
| 11-22 | [Adventures, Games and party size (VTTER-71)](decisions/2026-11-22-adventures-games-party-size.md) | Everyone writes adventures, private until shared. The Game Master switch gates sharing, not authoring. Player ID is public. |
| 11-22 | [Games: the table people play from (VTTER-72)](decisions/2026-11-22-games.md) | One GM (or none for solo), players and one adventure at a time. Only a GM invites or removes. 20 people is an abuse limit. |
