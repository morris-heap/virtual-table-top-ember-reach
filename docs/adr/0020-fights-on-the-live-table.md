# ADR 0020: Fights on the live table

- **Status:** Accepted (2026-12-20)
- **Jira:** VTTER-36 (VTTER-157 folded in), in VTTER-140. Builds on [ADR 0014](0014-gamesets-and-property-tables.md)
  (points 9–10: audiences, numbered live state), [ADR 0017](0017-live-shared-table.md) (the live table) and the table
  engine (VTTER-133, VTTER-155).

## Context

The table engine (`app/src/engine/gameset/`) runs a whole fight from a GameSet: turns from cards, hands and sleeves,
combos, attacks and dodges, Grit, Wounds, chips and Dread. Until now it only ran on one device, in the slices, with the
playtest characters. The live table syncs each character's values between devices but runs no rules. A Game needs a
fight that the GM and every player run from their own devices, saved so it resumes where it stopped, with each member
seeing only what is theirs to see: never a foe's hidden cards, a foe's numbers or a target number.

## Decision

- **The engine runs in the API.** `api/src/fight.ts` imports the engine (as the API already imports `app/src/engine`) and
  runs each request there. **Dice are rolled in the API** from the platform's crypto source. A page never sends a die,
  a result or a draw. This follows the 2026-11-29 decision (battles use server-rolled dice). Emberreach's published
  version says `dice: "device"`, which the engine doesn't read; the version file isn't changed.
- **A GameSet says how its people become a fight:** `data/gamesets/<id>/combat.json`. It covers how a saved sheet and an
  adventure's stat block fill an Entity's row, which live values follow which Entity values (both ways), the table's
  values and tokens, the GM's setup choices, what the GM may set by hand, when an attack on a character waits for its
  player, and what the tracker shows. It is published as the `combat` section of the version it runs with
  ([ADR 0021](0021-a-version-holds-the-whole-game.md)). `tools/gameset-guard/shipped.mjs` puts that section and the version's rules into `data/gamesets/fights.json`, which the API imports (and since VTTER-89 the app, for a practice roll only). `npm run gameset --
  check` holds it to `tools/importer/src/gameset/combat.ts`. A GameSet without one offers no fight. Shared code names
  none of it.
- **The fight lives on the live item** as `fight`, written whole with the rest under the same numbered condition, and
  removed when it ends. A change is the live route's fifth kind, `fight`: the GM starts one (the characters at the
  table, foes from the adventure with counts, the setup choices) or ends one; everything else is an engine request.
  The Game's characters and the adventure's foes are added as rows to a copy of the engine, and those rows are stored with
  the fight, so the published version never changes. A foe whose id is a row of the GameSet keeps that row; its stat
  block fills only what the row leaves out. The fight keeps its newest 200 log entries; the table log holds the rest.
- **Who may do what** is checked in one function (`checkAllowed`):
  - A player acts only for their own character, and plays only their own hand.
  - The GM plays the foes, may act for anyone, and alone starts and ends a fight, ends a round, and sets values or
    conditions by hand.
  - A rule's question is answered only by whoever controls the Entity it asks about.
  - An attack the GM declares on a character waits for that character's player to roll, under the GameSet's
    `targetRolls` (Emberreach: in the Storyteller style). Nobody else can roll it.
  - While a request waits, only its answer, its roll or a cancel goes through. While it waits for its target's roll, an action the
    GameSet's `answers` lists may go first, for that target; the roll then waits again (VTTER-359).
  - Not a member gets the same 404 as ever. Not yours gets 403. Refused by the rules gets 400. Stale or waiting gets 409.
- **A paused request replays exactly.** The engine reports the draws a request made before its question, and the API
  stores them with the request and its asker. The answer reruns it with those draws, so an answer can't reroll anything.
- **A character fights with the attacks on its sheet** (`characters.attacks`, VTTER-89). Each line becomes a weapon row of its
  own when the fight starts, and picking one is an action of the GameSet. The sheet's To hit and damage are rolled as
  written, with a warning to its player when the rules give another number. A sheet edited later counts from the next fight.
- **Everyone sees how an attack came out** (VTTER-89): the rules' `note` steps on the attacker say the degree and the damage
  rolled, never the target number, the margin or what a foe has left. *Since 2026-12-24 (VTTER-333)* a roll and its notes are one card
  (`rollCards.ts`), and `openTargets` lets everyone read the target of rolls made while the Game's setting shows it.
- **The GM can put a value right** (`correct`, VTTER-89), such as a foe's Grit. It may bring back an Entity that was taken
  out, and a fight that ended because of it goes on. Nobody else may ask for it, and only the GM is sent the values.
- **A practice roll never touches the API** (`practice`, VTTER-89). It is the one place the app itself runs a GameSet's fight rules:
  one attack from the sheet at a made-up foe, with dice rolled on the device, because nothing is saved and nobody else
  sees it.
- **Some actions are the GM's alone** (`gmActions` in `combat.json`, VTTER-281): a player isn't offered them, and gets a
  403 for asking. Emberreach's are the loot, the rests and
  handing out chips. The crew all in was one until VTTER-374; now every player agrees to it (`agree`).
- **A turn ends when it is spent** (`turns` in `combat.json`, VTTER-310). After each request the engine asks whether anything the turn has can
  still be used, and if not ends it and puts the card away in the same change. `skip` gives up one thing. The view's `turn` says what is left, and
  goes only to whoever may take the turn. A player's token move in a fight takes the action the GameSet names for it, and both are saved
  together or not at all (VTTER-307). When the GM moves the token of a foe, or of a character of their own, on its turn, that is its Move
  while it has one, but the GM is never refused, and no player's log says so: a token they can't see may have moved (VTTER-354).
- **Whoever may take the turn is sent what they can't do too** (`can.blocked`, VTTER-354), each with why. The words are the GameSet's (`needs`).
  An action held back by anything it has no words for is left out, so a reason never tells of a hidden foe or a foe's numbers.
- **Every member's view is built field by field** (`fightView`). A player never gets:
  - a foe's hand (it shows face down, as a count), unless the GameSet has that Side play open (`openSides`, VTTER-360), or a sleeved card that isn't theirs. The GM isn't sent a player's either (VTTER-264);
  - a foe's values the GameSet marks `gmOnly` (Emberreach: Grit, Defense and phase, so foe Grit is the GM's alone);
  - a value that `knows` a condition (Emberreach: how hurt a foe looks), unless a character of theirs has it, and never of a fighter whose token
    they can't see. One with no token reads the same (VTTER-359);
  - a `gmOnly` value with `once` (Emberreach: a foe's counter), until the GM has done what makes it everyone's (VTTER-370);
  - a roll's target number or margin;
  - a foe's rolls or a rule's note on a foe;
  - a change to a value the GameSet doesn't show or follow;
  - anyone else's question;
  - a Cognito id (`owners` and `pending.by` stay in the item).

  The table log gets the same player-safe lines, one entry per change.
- **The live table follows the fight.** After every fight change the mirrored values (Grit, Ember, Wounds, conditions,
  chips and the rest) are written to each character's live state, and Dread to the table, so the party strip, chips and
  the end-of-adventure write-back (VTTER-229) need no change. A pot of tokens is the table's own (VTTER-281); for a pot that is a
  number, tokens that go into it are recorded against the character whose tokens went down. `once` in `combat.json` ties what
  can be done once an adventure to a flag in the fight. A value set by hand during a fight, or a token action, is taken into the fight, so
  the two always agree. Ending the adventure ends any fight left running.

## Consequences

- One fight change is one conditional write of the live item, now a few tens of KB with a fight: a four-character
  Pocketwarden fight stays well under 200 KB, inside DynamoDB's 400 KB item limit. No new item kind, index or IAM action.
- The engine and the published version (about 120 KB) are in the API's bundle. A view takes about 2 ms to build.
- Zones are narrated, so the rules run in open space. Range is held to before they run (next point).
- *Built 2026-12-23 (VTTER-240):* **an action is held to its range on the stage map**
  ([decision](../decisions/2026-12-23-attacks-keep-their-range.md)). `applyFight` and `fightView` take a `field`: the map's size, the GameSet's bands,
  and the hexes of the fighters whose token this member may see. The API builds it for each member, so a view and a refusal
  can't tell of a hidden token. An action's `aims` rule says how far it goes and what area it covers. A request names a `hex` for an area,
  and the API works out who is in it. `aimed` keeps who the last action was aimed at until the turn moves on.
  Since VTTER-372 an area may be a cone, sizes are in the GameSet's own measure, and `Field.hex` turns them into hexes.
- *Built 2026-12-28 (VTTER-372):* **an action can raise a wall** ([decision](../decisions/2026-12-28-walls-that-stay.md)). A request names its first `hex` and one it runs
  `towards`; the API works out the rest, and drops any `cells` it is sent. Once the whole action is done it logs a `raised` entry, and the wall is kept in the live state's
  `walls`, by map id, in the same write, so one undo takes back both. After every change `wallsPass` removes those whose rounds are up or whose fight is over.
- *Built 2026-12-23 (VTTER-262):* **a view carries the turns left in the round** (`order`), worked out by the engine for whichever
  turn order it runs, with a card the member may not see face down and a sleeved one left out. **Fighters are joined to the
  tokens on the stage map** (`api/src/fight-tokens.ts`), kept in the fight by map and joined again when a fight starts, the
  stage or cast changes, or a token is shown. A view's `tokens` holds only those its member may see. No rule reads them. A fight
  that was under way before this has its foes joined at the next such change.
- *Built 2026-12-23 (VTTER-306):* **the GM starts a fight from the tokens on the stage map**. The request names them (`tokens`), each
  becomes one foe joined to that token, and on that map no other token is joined to a foe (`picked`). **A fighter out of play is marked
  on its token** after every change that touches the fight, by the mark whose GameSet says `out`. The mark is kept with the tokens
  (`places`), not in the fight, so it stays when the fight ends, and it goes to nobody who isn't sent the token.
- *Built 2026-12-27 (VTTER-352):* **a start may also show the players the tokens it names** (`show`), in the same change, so one undo takes
  back both. One that is GM only on the map is refused, and then nothing starts ([decision](../decisions/2026-12-27-start-combat.md)).
- *Built 2026-12-23 (VTTER-305):* **the GM brings foes on the map into a fight that is under way** (`enter`, naming tokens). They get
  cards from the next round. Taking a foe's token off the map takes the foe out of the fight, which ends if no foe is left.
- *Built 2026-12-28 (VTTER-359):* **an Entity may take whole turns in a row on one card**. The GameSet's `again` names the Property that counts
  them. Its card stays in play until they are over, so the round waits for them, and no sleeved card breaks in.
- *Built 2026-12-28 (VTTER-359):* **a rule can move a token** ([decision](../decisions/2026-12-28-sparks-in-a-fight.md)). A `move` step pauses with a
  `place` question for whoever used the rule. The API works out the hexes from the map (`carriedTo`) and checks the answer against them again. Those it
  shows leave out only what that member can see is taken, so they can't tell of a hidden token. The move and the token's place are saved in
  one write, so one undo takes back both.
- *Built 2026-12-27 (VTTER-353):* **`enter` brings in anyone who isn't in the fight** ([decision](../decisions/2026-12-27-add-to-a-fight.md)): tokens, counted
  foes (with `place`, put on the map first, in the same change), and characters and allies by id (`who`). `arrivals` in `combat.json` says whether they act from the next
  round or in this one, and `joining` in the order names those who wait. `leave` takes one foe out. The GM's view says who may be added (`joining`); nobody else's does.
- *Built 2026-12-27 (VTTER-337):* **the GM takes back the last action** ([decision](../decisions/2026-12-27-undo-in-a-fight.md)). Each change made
  during a fight leaves the steps that put back what it changed, on the live item as `undo` (at most 20, and 120 KB). They are found by
  comparing the table before and after, so they name no game's values. The fight's log is left out: an undone line stays as a blank `undone`
  one, because a page knows a roll by its line's number and must never take a new roll for one it has shown.
- *Built 2026-12-28 (VTTER-360):* **a fight runs itself where its GameSet says so** (`byItself` in `combat.json`, [decision](../decisions/2026-12-28-combat-runs-itself.md)).
  After every change while the table is running, and in the same write, the API draws the hands that need nobody, ends a spent round and closes a fight that is over (`runOn`,
  `closeFight`). It ends at most one round for each change, and nothing while a request waits. Who has theirs drawn for them is `autoDraw`, Cognito ids like `autoRoll`. A closed fight
  leaves `ended`: how it ended and the dice that did it, kept once for the GM and once for players, until the next fight, scene or map. An undo that brings the fight back takes it away.
- *Built 2026-12-30 (VTTER-376):* **a turn starts with its card where the GameSet says so** (`byItself.turns`, [decision](../decisions/2026-12-30-turns-start-with-their-card.md)), in `runOn` like the rest. A request
  that can set a turn going (`play`, `combo`, `endTurn`, `skip`, `finish`) may say `byHand`, so the dice that turn starts with wait for the player who asked. It counts only for a turn of their own.
- *Built 2026-12-22 (VTTER-220):* **the GM style is a setting of the Game**, not a choice made at each fight. A GameSet lists
  such settings under `gameSettings` in its `character.json`, with their options and default; a setup choice in `combat.json` with
  the same name takes the Game's value and isn't asked for again. Only the GM changes one, through `PUT /games/:id`, and the
  API refuses (409) while a fight is under way, because a fight keeps the style it started with. A solo Game always has the
  defaults. A character's number that only one option uses (Emberreach: Defense, in the Dice-rolling style) is worked out on
  read, never stored, and `when` on a row of `show` keeps it out of the other style's tracker. A roll the rules mark
  `by: gm` is logged as the GM's: the GM sees the dice and the number to meet, and a player only the total.
- *Built 2026-12-22 (VTTER-234):* **a view carries the dice** of the rolls its member may see (`rolls`), so each page can show
  them landing on the stage. The GM's own rolls and the foes' are in the GM's view only, until the GM's `share` request marks
  them as shown to the table.
- *Built 2026-12-22 (VTTER-301):* **a roll can wait for its dice to be thrown by hand**. See [ADR 0023](0023-dice-thrown-at-the-table.md).
- *Built 2026-12-23 (VTTER-231):* **an adventure's own prompts** show over the table when they matter
  ([decision](../decisions/2026-12-23-adventure-prompts.md)). They are worked out on read from the live state and never stored in it.
- Sessions and resuming an adventure are VTTER-230; a fight already resumes from the live item.
- *Built 2026-12-29 (VTTER-374):* **an action may need everyone's yes** (`agree` in `combat.json`): each other player is asked, nothing is
  paid or rolled until all agree, and one *no* drops it. A turn's own strip has an End turn, for whoever may take the turn.
