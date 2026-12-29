# Emberreach — a tabletop RPG (working title)

*This repo also holds **Fissionbreak**, a mech battle game, and the app that will run both as
[GameSets](docs/object-model/README.md). Everything below is about Emberreach unless it says otherwise.*

A fantasy tabletop roleplaying game in the classic dungeon-crawl structure:
a Game Master (GM) runs the world, 3–5 players run heroes,
and the group explores ruins, fights monsters, and levels up over a campaign.

**Status:** v0.51 rules. The app plays them, apart from Clashes, Resonance and most of what Oaths and Sparks do in a fight, which
the GM applies by hand. No group has playtested them yet; the [v0.32 playtest packet](playtest/v0.32/README.md) is ready.

## The pitch

The islands are adrift. Rivers run through the sky, hail falls in chunks the size of ships, and most of the world isn't on
any map. Behind it all is the **Emberreach**, or just the Reach: a hidden dimension of pure chaos that keeps bending the
world's rules. A rare few people are born with an **Ember**, a soul with a close connection to the Reach and one strange
power, a **Spark**, that no one else has. The heroes are **Ember-bearers**. Gathered together they make a **Flame**, and
they sail out to see what's there, and bring some of it back.

## Design pillars

1. **Fast to learn, deep to master.** One core roll covers everything. A new player
   should be making characters and rolling dice within 15 minutes.
2. **Players roll the dice.** In the Storyteller GM style the GM rolls nothing: heroes roll to hit *and* to dodge,
   so every roll is a player's moment and the GM is free to narrate. A GM who wants dice can pick the Dice-rolling
   style, with the same odds.
3. **Fail forward.** A near-miss means you succeed at a cost, so you rarely get "nothing happens."
4. **Tactical, not fiddly.** Combat has real choices (positioning, the cards you play and pass, chips on the line,
   combos) without a grid being required.
5. **Heroes get hurt, rarely die.** Grit absorbs hits. Wounds have lasting bite.
   Death is possible, but it's a choice the table sees coming.
6. **Pirates at a card table.** Cards decide turns, chips go on the line, and dice explode when someone goes big.
   Teamwork is the core of combat: pass a card, build a combo.

## Repository layout

| Path | Contents |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Instructions for AI agents (other agents are pointed here by [AGENTS.md](AGENTS.md)) |
| [docs/decisions.md](docs/decisions.md) | Log of locked design decisions |
| [rules/core-rules.md](rules/core-rules.md) | Core rules: the roll, characters, combat, magic, advancement |
| [rules/quickstart.md](rules/quickstart.md) | The quickstart for new players: make a hero in 15 minutes and play a first scene |
| [rules/sparks.md](rules/sparks.md) | Spark Catalogue: the powers Ember-bearers carry |
| [docs/lore/primer.md](docs/lore/primer.md) | The world's lore: flavor and setting |
| [rules/gm-guide.md](rules/gm-guide.md) | Running the game: foes, encounter building, a starter adventure |
| [rules/fissionbreak.md](rules/fissionbreak.md) | Fissionbreak: the mech battle game's rules (v0.2 draft) |
| [sheets/character-sheet.md](sheets/character-sheet.md) | Printable/fillable character sheet template |
| [playtest/v0.32/](playtest/v0.32/README.md) | The playtest packet: quickstart, nine ready-to-play heroes, the one-shot, a GM cheat sheet, a session log and a feedback form. The app's pre-made heroes (`data/pregens.json`) are checked against it |
| [app/](app/) | Online companion app, live at https://emberreach.morris-heap.com/ |
| [api/](api/) | Companion API (AWS Lambda + DynamoDB, us-east-2) for saved characters |
| [infra/](infra/) | AWS CDK app that deploys the API and its table |
| [tools/print/](tools/print/README.md) | Builds the rulebook, or any book in the Library, as a PDF: `node tools/print/build.mjs` |
| [tools/rules-check/](tools/rules-check/README.md) | Checks that the rules documents and the data agree, and that no retired term is back |
| [data/](data/) | Game numbers and built-in adventures as JSON, shared by the app and API and checked against the rules |
| [docs/adr/](docs/adr/) | Architecture decision records |
| [docs/mockups/](docs/mockups/) | UI mockups (character sheet, dice tray, map editor) |
| [docs/object-model/](docs/object-model/README.md) | The universal object model: GameSets, PropertyTables and every object a game is made of |
| [docs/map-model/](docs/map-model/README.md) | The layered map object model: what a map is made of |

## Roadmap

- **v0.1 (this pass):** core rules, 6 callings, 5 ancestries, 8 foes, a one-shot adventure.
- **v0.2:** settle the v0.1 open questions (done), first playtest, then rebalance the numbers (Grit, damage, Difficulty bands).
- **Before any public release:** run a formal trademark search on the name "Emberreach".
- **v0.3:** the Kilnheart, a seventh Calling (done).
- **v0.4:** Terrain: Difficult and Impassable zones (done). Still to come: levels 6–10 talents, more spells,
  magic items, a second adventure.
- **v0.5:** a Fast action, and what talents and items cost (done).
- **v0.6:** death rolls are Spirit Tests, stabilizing, getting back up, and the Last Stand's turn (done).
- **v0.7:** allies: a Friendly NPC or foe fights on its hero's turn, and that hero's player rolls for it (done).
- **v0.8:** the [playtest packet](playtest/README.md), and four fixes it needed: soot pits are Difficult terrain, the Soot
  King is for a level 1–2 party, Ash Crown names who sees in darkness, and a kit gives a d8 Supply die (done).
- **v0.9:** starting Attributes are a point-buy: 6 points, +3 on one Attribute at most, one may drop to −1 (done).
- **v0.29:** initiative, Boss turns, Heat, Plunder and Peril, two new Callings, Sparks, Oathbreaks and Clashes (rules written, and the
  [paper playtest packet](playtest/v0.32/README.md) is ready).
- **v0.30:** Soulless replaces undead, Reach Leaks and *Seal the Breach*, and the Flamekeepers in the lore. The starter
  adventure is now *The Pocketwarden*.
- **v0.31:** the Ember deck sets turns, face-card combos, chips are personal Heat with bets, Mythic chips and All in,
  damage dice that explode on a gamble, doubled criticals, and two GM styles (rules written, and the
  [combat simulator](tools/combat-sim/README.md) plays them; the [v0.32 playtest packet](playtest/v0.32/README.md) teaches them).
- **GM guide v0.13:** a foe's attack reaches Reach unless its stat block says otherwise.
- **v0.51:** *Taunt* reaches every foe within Near, and a crew all in needs every player to agree (VTTER-374).
- **v0.50:** a Boss is **Tough**: it takes half damage until a hero uses its counter. Boss fights last 4 to 5 rounds: the
  Pocketwarden has 220 Grit and one bigger attack a turn, and the other Bosses are retuned (VTTER-371, GM guide v0.20).
- **v0.49:** chips are drawn blind, and gambled or spent by colour. Heat is every chip the crew holds, weighed against the GM's
  Dread (VTTER-369, GM guide v0.19).
- **v0.48:** a foe's counter is earned with clues, by studying it, and no chip reveals it (VTTER-370, GM guide v0.18).
- **v0.47:** walls that stay on the map, and the *Reachglass* and *Hearthline* spells (VTTER-372, Spark Catalogue v0.10).
- **v0.46:** cones, distances in feet on a map (a hex is 5 ft), and the *Cinderfan* spell (VTTER-372, Spark Catalogue v0.9).
- **v0.45:** foes' hands are face up to everyone, and only a sleeved card is hidden (VTTER-360, GM guide v0.17).
- **v0.44:** a foe has a Fast action each turn too, for something quick and never an attack (VTTER-354, GM guide v0.16).
- **v0.43:** doors: opening one is free, picking a lock takes an Action and a Test, and a secret one must be spotted (VTTER-209).
- **v0.42:** ten gaps closed (VTTER-314): one death roll a round, casters gain a talent and a spell each level, a Hide Test, spells
  that double on a natural 20, and six Spark and Backlash names that were used twice (Spark Catalogue v0.8).
- **v0.41:** one game, read end to end (VTTER-314): a list of words with one meaning each, the basic actions spelled out, and
  text that contradicted settled decisions fixed. The [findings](docs/reviews/2026-12-25-rules-coherence.md) list the rest.
- **GM guide v0.14:** how to run journeys, downtime and the hearth-town.
- **v0.40:** Spark fixes found in review: going Down is about Wound slots, not 0 Grit, so *Fight On*, *Rise Again* and
  *From the Ashes* say what they do about them; §6.2 lists Spark Reactions; and the effect menu prices what the
  catalogue costs (Spark Catalogue v0.6).
- **v0.39:** the eight provisional Sparks are written in full (Spark Catalogue v0.5), a Trick may be a Reaction, and
  Proficiency adds to Spark Tests.
- **v0.38:** *Pinning Shot* stops a foe from moving on its next turn, not only until that turn starts.
- **v0.37:** on a hex map, a defeated foe or a dead hero no longer fills its hex.
- **v0.36:** the GM's starting Dread counts characters, not players.
- **v0.35:** Dread is real chips that everyone can see, one chip pays for one thing by its colour, and the crew can go all in
  together once an adventure.
- **v0.34:** the GM gambles a chip by its colour, and a player who dodges wins that chip.
- **v0.33:** on a hex map one creature fits a hex, Reach is the next hex, and the other range bands move out one.
- **v0.32:** every foe acts once a round, and a foe group's extra cards buy bonus attacks; a Hard encounter costs
  budget × 1.25. GM guide v0.9: the Pocketwarden is Grit 105 with a phase 2, *Inside Out* (balanced in the simulator).
- **Digital companion (in progress):** the Test roller, with your own chips to gamble and spend, is live. The API for saved
  characters and sign-in (Cognito, VTTER-53) are live. Signed-in players get a Home with their heroes and
  adventures, a profile with a player ID and a Game Master switch, and can write private adventures (VTTER-71).
  They can start a solo Game on a built-in adventure, and a Game Master can run a public or private Game for friends
  (VTTER-72, up to 5 heroes recommended). A friends list by player ID or, if they allow it, display name (VTTER-73, VTTER-108) lets players share adventures with
  friends and lets a Game Master invite from it, friends can chat to arrange a session (VTTER-109), and you can see which friends are online (VTTER-73). Next: the character sheet with guided creation (VTTER-47).
- **Later:** the combat tracker, a live shared table with a shared roll log, rolling straight from
  the sheet, hex maps built on the [layered map model](docs/map-model/README.md) with a GM layer and fog of war,
  art direction.
- **GameSets (planned, VTTER-130):** make the app universal, so a game is mostly data. Express Emberreach as the first
  GameSet, build the combat tracker and sheet rolling on it, then add Fissionbreak, which is played from Scenarios.
- **Scope (locked 2026-11-25, amended 2026-11-29):** the app runs GameSets that *we* make and automates their rules.
  No dynamic lighting, 3D terrain, user scripting, GameSet editor for users (for now), marketplace or built-in
  video. Fog of war is in (amended 2026-11-26), as a GM setting. Joining a GM's Game is always free.
  See [docs/decisions.md](docs/decisions.md).

## Working with AI agents

Agent instructions live in [CLAUDE.md](CLAUDE.md), which imports the decisions log. Each area
(`app/`, `api/`, `infra/`, `data/`, two of the tools) has its own `CLAUDE.md` for the rules only it needs. [AGENTS.md](AGENTS.md) is a stub pointing at it, so agents that look
for that conventional path still find the rules. When we agree on a rule, it goes into
[docs/decisions.md](docs/decisions.md) and the matching rules file in the same commit.
Agents are told to read those files before making changes.

## Open design questions

See the end of [rules/core-rules.md](rules/core-rules.md#open-questions).
