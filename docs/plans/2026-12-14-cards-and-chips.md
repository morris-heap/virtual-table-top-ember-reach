# Emberreach design decisions and open questions

Dec 13, 2026 · @Cameron Morris

*Landed in core rules v0.31, GM guide v0.8 and Spark Catalogue v0.4 (VTTER-204). The open questions now live at the end
of [the core rules](../../rules/core-rules.md#open-questions).*

## Design pillars

Emberreach is a GM-first discovery game: the system hands the GM building blocks for whimsical, never-before-seen places, and the crew explores them together.

- **Discovery over lore.** The world is largely unknown and the lore is a backdrop, not the centerpiece.
- **Teamwork is the core of combat.** Players plan moves together and combo off each other.
- **Loot meets personal growth.** Every hero is an Ember-bearer with a Spark, and gear-focused callings (Longshot, Anchor) still chase signature weapons. Loot should play with Sparks, not compete with them.
- **Pirates at a card table.** Cards decide turns, chips go on the line, dice explode when someone goes big.

## Combat

Combat runs on an Ember deck instead of an action economy or hero and villain phases, with opposed rolls instead of armor class.

**Turns and cards**

- Combat starts with a draw from the Ember deck; card value sets turn order and suit breaks ties. Heroes and villains act interleaved by card; there is no separate hero phase or villain phase.
- Hand size: a Wits Test against DC 12. Everyone draws 1 card, a Wits Test adds 1 more on a success and 1 more on a Strong success, so 3 at most. With Wits +2 that averages about 1.85 cards. Talents change which cards you get, not how many, and come from a universal list any hero can pick from: for example, Weather Eye (draw 1 extra card, then discard 1). One card = one action, replacing the Fast action / Action economy.
- Hands are face up to the party, and passing a card to a teammate is free. Teamwork never costs a resource.
- Heroes can sleeve a card to hold it for a later round. Everyone has one sleeve slot (the Silvertongue may get two), and a sleeved card doesn't count toward the 3-card hand limit. Heroes redraw a fresh hand every round, and sleeved cards carry over. A sleeved card keeps its own rank and wins ties. Play it to interrupt another turn, between actions and never mid-roll, as long as it outranks the card being played. Foes can interrupt the same way.
- Jokers let the Reach throw chaos into the round, as a Plunder or a Peril.

**Combos**

- Combos are anything the players cook up, not a fixed list of moves (think one hero launching another into a villain for a big hit).
- Combos are rare and special: two heroes must hold the same high card: Jacks, Queens, Kings or Aces. The higher the card, the stronger the combo (Jack weakest, Ace strongest). With 4 heroes, a match turns up about 1 round in 3. The two cards' suits flavor the combo, and each suit adds its own effect. Draft themes: Clubs luck, Hearts raw power, Spades weapon skill, Diamonds defense.

**Draft suit effects** (each of the two cards adds its suit's row, at the pair's value; Aces also make every damage die in the combo explode)

| Suit | Jacks | Queens | Kings | Aces |
| --- | --- | --- | --- | --- |
| **Hearts** (power) | Finisher's hit +1 weapon die | +2 weapon dice | +3 weapon dice | +4 weapon dice |
| **Spades** (weapon) | One rider: Prone, push 1 zone or disarm | One rider, and the hit can't be Glancing | Two riders, and the hit can't be Glancing | Two riders, and the foe is Stunned until the end of its next turn (a Boss loses only one turn) |
| **Clubs** (luck) | Both combo rolls get a Plunder | Plunder, plus reroll one die | Plunder, reroll, and Stoke 1 Heat | The finisher's roll counts as a Natural 20, and Stoke 2 Heat |
| **Diamonds** (defense) | Both combo heroes +2 Dodge until their next turn | Every ally in their zone +2 Dodge | Allies in the zone +2 Dodge and recover 1d6 Grit | Until the next round, no hero can take a Wound (damage stops at 0 Grit) |

Rough damage at level 1 (weapon d8 + 2): a normal hit averages about 6.5. A Jacks Hearts combo adds about 4.5. An Aces Hearts and Clubs combo lands about 35, half of the Pocketwarden's 70 Grit. A pair of Jokers is pure chaos: both heroes take an extra Action, and every die they roll explodes until the end of the round.

**The GM's side**

- Bosses draw a hand sized to the party, so a single villain stops getting swarmed.
- Foes combo only when a trait allows it, such as Packbound for beasts that hunt together or Drilled for trained soldiers. A villain's own crew of Ember-bearers forms a Flame, so they can combo freely, like the heroes. Breaking the pack or downing the officer breaks the combo.
- The GM can sleeve cards and throw a Peril at the heroes on a Joker.
- An Ace up the GM's sleeve can steal a hero's success: once per scene, only with an Ace actually sleeved from the initiative deal, and only for the creature whose card it was.
- A foe's sleeved card shows face down on the GM's side of the table and in the combat tracker, so everyone can see who is holding one, but not which card it is. That lets the GM bluff with a low card.
- Two GM styles with identical odds, chosen per Game. Stat blocks keep only the Attack DC; the GM's attack bonus is worked out from it. Word every rule so it works in both styles ("turn a foe's hit into a miss," not "turn a failed dodge into a success"). **Storyteller** (current rules): heroes roll to dodge against a foe's Attack DC, and the GM rolls nothing. **Dice-rolling GM:** the GM rolls d20 + (Attack DC − 10) against the hero's Defense (12 + Dodge), and a foe's natural 20 is a critical. Either way a foe crits 5% of the time.
- Foe damage is dice, not a flat number. Convert by average: 8 damage becomes 2d6 + 1. It explodes only when the GM gambles a Dread chip on the attack. If the GM loses that gamble, the targeted hero wins the chip. If they're at their chip cap, they give it to a teammate below the cap. If the whole crew is capped, it goes back to the chip bag. In Storyteller style, the targeted hero rolls it.

**Resolving attacks**

- Skill checks and attack rolls stay d20: d20 + Attribute + Skill against a fixed target, as in the current rules. Heroes roll to hit a foe's Defense (the name stays) and roll to dodge a foe's Attack DC. No contested rolls.
- Damage dice explode only when a chip is gambled on the attack: then, when a damage die rolls its highest face, roll it again and add it.
- A Strong success (beat Defense by 5+) adds +1 weapon die, on top of earning a chip. At level 1 that adds about 1.4 damage per swing. Every critical simply doubles damage: a natural 20 is a critical, for heroes and foes in either GM style.
- Damage layers: the weapon sets the base die, as in the current weapon table (light d6, pistol d8, musket d12), and when your Spark is part of the attack, your weapon die steps up a size at each stage (d8 at Kindled, d10 at Burning, d12 at Ignited). The ladder runs d4, d6, d8, d10, d12, 2d6, 2d8, so a weapon that starts at d12 steps to 2d6, then 2d8.

**Health**

- Health stays as Grit plus wounds for now: Grit soaks hits, and wounds are lasting damage. Revisit after simulator runs if it feels like too much to track.

## Chips and gambling

Chips are the Heat: each hero keeps their own chips, and they carry over between scenes. Stoking Heat earns chips (Strong successes, Triumphs, taking a Wound, keeping your Oath), and Flaring spends them on the current Flare menu or on bets. The GM's pot is Dread. "Flare 3 Heat" in Clashes and Ignited Feats becomes "spend 3 chips." Each hero can hold at most 5 + their level in chips (6 at level 1), so saving up for a boss fight is a real strategy. At the start of every session, heroes below the cap draw from the chip bag. Draft bag (48 chips): 25 white (worth 1 Heat), 15 red (2) and 8 blue (3); each hero draws 3. The top tier, the **Mythic chip**, is never in the bag: the GM awards it for a legendary moment, usually in roleplay (a rousing speech, distracting a great foe, a deed that ignites a Spark). Only 2 Mythic chips exist, like the deck's 2 Jokers, so at most 2 heroes hold one at a time. A Mythic chip sits outside the chip cap, and once used it goes back to the GM to award again. A Mythic chip lost on a bet goes to the GM's pot instead: the GM can spend it once on a villain, and then it returns to the GM to award again.

**Mythic chip menus** (pick one when you spend it)

| Hero | Villain (only from a Mythic chip lost on a bet) |
| --- | --- |
| **Legend's moment:** your roll becomes a Triumph | **Not yet!** At 0 Grit, the villain rises with half its Grit, or jumps to its next Boss phase |
| **Unbreakable:** clear all your Wounds, and stand back up if you're Down | **Seize the moment:** the villain takes an extra turn right now, interrupting whoever is acting |
| **Everything explodes:** every die in your next action explodes | **Turn the tables:** one hero's success becomes an outright failure |

- Players can bet chips on any roll, in or out of combat: a wild lie, a leap across a sky current, a combo.
- Chip color sets its worth and its bet. Draft: white (1 Heat) buys 1-Heat Flares, and as a bet makes the hit's damage dice explode. Red (2 Heat) is the critical bet: a hit becomes a critical for double damage, and a critical deals triple. Blue (3 Heat) turns a miss into a hit, or buys 3-Heat Flares. The Mythic chip is the wild card. Bets work on skill checks too: white adds a Plunder, red turns a success into a Strong success and a Strong success into a Triumph, and blue turns a failure into a success at a cost.
- **Spend** a chip to turn a missed attack into a hit.
- **Gamble** a chip on an attack roll: if it hits, it becomes a critical for double damage, and if it rolls a critical, it deals triple damage. If it misses, the chip goes to the GM's pot.
- Win the bet and the bonus lands; lose and the chips go to the GM's pot for villain tricks. This keeps betting in check: a crew that bets every swing can gamble its chips away and arm the villain.
- Players can bet chips on a teammate's roll.
- **All in:** bet every chip on one move for a massive payoff, or lose them all to the pot. The whole crew can go all in on a combo.

**Where chips come from**

- A draw from the chip bag at the start of each session.
- GM awards for great play: combos, honoring an oath, making the table laugh.
- Beating a villain wins the GM's pot, so lost chips come back as loot.

## Sparks, oaths and heroes

Every hero is an Ember-bearer with a unique Spark that enhances their calling rather than sitting beside it as a gimmick.

- No two Sparks are alike. Players pick or roll one.
- Sparks grow Kindled, then Burning (level 4+ and a deed of note that keeps your Oath), then Ignited (level 8+, in a Clash with a sworn enemy).
- Every Spark has a cost and a counter (for example, salt counters the Soup Spark).
- Spark stays part of every hero rather than becoming its own calling.
- Oaths are about conviction, not morality; the Emberreach has no alignment.
- Breaking an oath brings an Oathbreak, a lasting Peril on Spirit Tests. Coming back takes a new or mended oath plus a notable deed.
- Villains swear dark oaths; players swear them only in villain-arc campaigns.
- Party power uses Heat (resource), Stoke (build it) and Flare (spend it). Plunder and Peril add or subtract a die, and the GM spends Dread.

## World and navigation

The sea is a drifting archipelago held together by four anchored islands that sit on Emberreach nodes.

- Most islands drift, smaller ones faster, riding currents that orbit the anchored islands. Island hearts repel each other through the Emberreach, so collisions are rare, legendary events that merge islands into new biomes.
- The four anchored islands: a paradise kingdom, a volcanic hellscape, a crystal-hollow gateway to the inner earth, and a sky island that hovers fixed above its node. Kingdoms fight over the nodes.
- The volcanic island is settled because its node is worth the hardship, likely by hardy folk such as Stoneborn or Kilnhearts.
- The sky island is more rumor than known fact; proving it exists makes a late-campaign payoff.
- The sea is split into distinct named regions with their own hazards: each anchored island shapes its own sea, overlapping orbits create a churning chaos zone, and a windless dead zone may lie beneath the sky island.
- Navigation: Tethers (rare shards of an island's heart that always point home) and the Wayflame lantern, which leans toward the nearest heart.
- A world-builder book is planned: how to make an island, how the world works, the economy, and the factions fighting for power.

## Fit with the v0.30 core rules

Several of these ideas would replace rules that the repo marks as locked, so each needs your sign-off and a decision entry before it goes into the rules.

| Idea | Current rule (v0.30) | What changes |
| --- | --- | --- |
| Card initiative | d20 + Wits; a Boss takes 1 turn per 2 heroes (2026-12-08). Hero and villain phases are already gone | Decided: replaces the initiative decision |
| One card = one action | Action, Fast action, Move and Reaction each turn | Decided in principle; what one card buys (Action, Fast action, Move, Reaction) is still open |
| Opposed attack rolls, GM rolls foe defense | Players roll all dice; the GM rolls only foe initiative against fixed Defense and Attack DCs (locked pillar) | Decided: keep fixed targets; no contested rolls |
| Trait die types d4 to d12 | d20 + Attribute + Skill vs DC (locked core roll) | Decided: keep the d20 for skill checks and attacks; die types and explosions are for damage |
| Chips, betting and the GM pot | Heat (party pool, max 6) and Dread (GM pool) | Decided: chips are Heat, and the GM's pot is Dread |
| All in | A Clash's Last Resort spends all personal Heat | Overlaps with Last Resort |
| Exploding damage dice | A critical maxes the weapon die, then rolls it again | Decided: damage dice explode. Chip bets add double and triple damage on top |
| Combos between heroes | Heroes with turns in a row may act in any order; Help gives a Plunder | Builds on teaming up |
| Boss hand sized to the party | Bosses already get extra turns, plus 1 more for 3 Dread | Partly solved already |

## Open questions

**Combat**

- [ ] Write the universal list of card-quality talents.
- [ ] Playtest how often sleeved-card interrupts happen, and whether they slow the table down.
- [ ] Sleeving: can Jokers be sleeved, are sleeved cards discarded when the scene ends, and does the Silvertongue get a second slot?
- [ ] Playtest the draft suit effects, especially the Aces Spades stun against Bosses and the Aces Diamonds Wound shield.
- [ ] Run both GM styles through the simulator and confirm the hit and crit odds match.
- [ ] Cash-in menu: which shiny things saved chips buy (removing a Wound, gear upgrades, an extra talent), when you can cash in, and whether chips are capped or cash out at the end of a session.

**Chips**

- [ ] Chip tiers: confirm the bag mix and 3 draws per session.
- [ ] Can a blue chip also turn a foe's hit into a miss?
- [ ] Can the GM gamble Dread on more than attacks, such as a villain's Spark or a foe's Will attack?
- [ ] Playtest whether double-damage criticals hit too hard against low-level heroes in Dice-rolling GM style.
- [ ] Can heroes bet chips on dodges and skill checks, with their own payoffs?
- [ ] Playtest the Mythic chip menus, especially Not yet! and Unbreakable.
- [ ] What the GM can buy with the pot, and whether a success stolen with a sleeved Ace becomes a failure or a success at a cost.
- [ ] Do chips also feed Spark growth or experience?

**Sparks and oaths**

- [ ] How to handle players who swear an oath and then deliberately ignore it.
- [ ] Whether heroic acts make an Ember grow.

**World**

- [ ] Names, hazards and borders of the sea regions.
- [ ] Sketches of each anchored island, and whether the forge stays part of the lore.
- [ ] How loot ties into Sparks (Spark-reactive relics, minerals, Tethers, ship upgrades).

## Simulator next steps

The Pocketwarden boss loses to the heroes about 95% of the time; the target for a boss is roughly 60 to 75%.

1. Rerun the current v0.30 Pocketwarden fight first, since Boss turns changed on 2026-12-08, then rebuild it with card initiative, a party-sized boss hand, chip bets and dice damage for foes.
2. Run the new version side by side with the v0.30 initiative version and compare win rates.
3. Log more than wins: health left, heroes knocked down, and how often one hit takes a hero from full to down.
4. Measure how often face-card matches and Jokers come up with the chosen hand size.
5. Run the Dice-rolling GM style and check whether double-damage foe criticals hit level 1 heroes too hard.
6. Move to paper playtests once the numbers look right.

## Implementation handoff (for the Claude Code agent)

Start with one rules-design ticket that lands the approved decisions in the rules documents, then extend the simulator, and only then touch `/data` and the app. Everything marked decided in this doc was approved by Cameron on 2026-12-14; anything marked Proposed, plus the Open questions, is not approved and goes into the core rules' Open questions, never into a decision entry.

**Repo and workflow**

- Repo `morris-heap/virtual-table-top-ember-reach`, Jira project VTTER at `morris-heap.atlassian.net`. Follow `CLAUDE.md`.
- Run `/jira` with a description of the work: it chains `/start-work` (worktree on `VTTER-<n>-<slug>` from `origin/main`), `/create-plan`, `/change-rule` for every rule, `/create-tests`, and `/close-work` (PR, Jira In Review). Never merge the PR: merging deploys.
- `/change-rule` writes one dated file per decision in `docs/decisions/`, adds its row to `docs/decisions.md`, bumps the core rules to **v0.31** and the GM guide's minor version, and runs the ripple check.

**Suggested tickets**

1. **Task under VTTER-4: "Rules v0.31: Ember deck turns, chips as Heat, dice damage"** (docs only). Decision entries, `rules/core-rules.md`, `rules/gm-guide.md`, `rules/sparks.md`, `sheets/character-sheet.md`, `README.md` pillars. Link it to the tickets below as "relates to".
2. **Extend VTTER-202** (simulator) to model cards, face-card combos, chips, both GM styles and foe damage dice, then run the rebalance it already describes.
3. **`/data`, app and playtest packet** follow later: `CLAUDE.md` says `/data` and the app stay on v0.9 until the VTTER-170 stories land.

**Locked decisions this replaces**

| Locked decision | File | New rule |
| --- | --- | --- |
| Players roll all dice (v0.1 #4, README pillar) | `docs/decisions/2026-11-19-v0-1-foundation.md` | Storyteller GM style keeps it; Dice-rolling GM style is an option per Game |
| Initiative and Boss turns | `docs/decisions/2026-12-08-initiative-and-boss-turns.md` | Ember deck sets turns; a Boss draws a hand sized to the party |
| Fast action and talent costs | `docs/decisions/2026-12-03-fast-action-and-talent-costs.md` | One card = one action (details open, see below) |
| Heat cap 6, empties each scene (v0.2 #3) | `docs/decisions/2026-11-21-v0-2-open-questions.md` | Chips are Heat: personal, carry over, cap 5 + level |
| Critical maxes the die, then rolls again | `rules/core-rules.md` §6.4 | Every critical doubles damage |
| Foes deal flat damage | `rules/gm-guide.md` stat blocks | Foe damage is dice (8 becomes 2d6 + 1) |

**Files the ripple check must reach**

- `rules/core-rules.md`: §1 (deck and chips), §2.1 (Strong success earns a chip), §6.1–6.2, §6.4–6.8, §6.10 (allies and Heat), §6.11, §6.13 (Clash Heat), §8.3 (Oath Stokes), §10.3 (Ignited Feat costs), Open questions.
- `rules/gm-guide.md` (every stat block's damage, Boss hands, Dread), `rules/sparks.md`, `sheets/character-sheet.md`, `README.md`.
- Later: `data/core.json`, `data/bestiary.json`, `data/adventures/pocketwarden.json`, `tools/combat-sim/`, `tools/importer/coverage/emberreach/` and `labels/shared/emberreach.json`, `playtest/v0.30/`.

**Jira tickets this affects** (all open as of 2026-12-14)

| Ticket | Status | What changes | Action |
| --- | --- | --- | --- |
| [VTTER-184](https://morris-heap.atlassian.net/browse/VTTER-184) Add initiative | Backlog | d20 + Wits and Boss turns 10 apart are replaced by the Ember deck and Boss hands | Rewrite its criteria after the rules land |
| [VTTER-180](https://morris-heap.atlassian.net/browse/VTTER-180) Foe Attributes and Boss rules | Backlog | Boss turns become a Boss hand; foe damage becomes dice | Amend the Boss-turn criteria |
| [VTTER-157](https://morris-heap.atlassian.net/browse/VTTER-157) Foe turns in a Game | Backlog | Must support both GM styles, GM Dread gambles and foe criticals | Amend scope |
| [VTTER-36](https://morris-heap.atlassian.net/browse/VTTER-36) Combat tracker | To Do | Shows cards (heroes face up, foe sleeves face down), each hero's chips and cap, Dread, Mythic chips | Amend |
| [VTTER-155](https://morris-heap.atlassian.net/browse/VTTER-155) Combat as GameSet tables | Backlog | Written against v0.27–v0.30 initiative, action economy, Heat and criticals | Retarget at v0.31 before work starts |
| [VTTER-185](https://morris-heap.atlassian.net/browse/VTTER-185) Legendary moments, Heat from Wounds | Backlog | A Wound now earns a chip | Amend wording |
| [VTTER-193](https://morris-heap.atlassian.net/browse/VTTER-193) Clashes | Backlog | Personal Heat pools and villain Flares are written in Heat; all in overlaps Last Resort | Amend once all in is decided |
| [VTTER-89](https://morris-heap.atlassian.net/browse/VTTER-89) Roll from the sheet | To Do | Heat, criticals, the Strong success damage die, chip bets | Amend |
| [VTTER-202](https://morris-heap.atlassian.net/browse/VTTER-202) Simulator follow-up | To Do | Main place to test the new rules | Extend (ticket 2 above) |
| [VTTER-6](https://morris-heap.atlassian.net/browse/VTTER-6) Balance pass | To Do | Must include cards, combos and chips | Add a note |
| [VTTER-135](https://morris-heap.atlassian.net/browse/VTTER-135) Server-rolled dice | To Do | The server should shuffle and deal the deck; face-down sleeves must be filtered by the API, like GM-only map objects | Add to scope |
| [VTTER-147](https://morris-heap.atlassian.net/browse/VTTER-147), [VTTER-160](https://morris-heap.atlassian.net/browse/VTTER-160), [VTTER-166](https://morris-heap.atlassian.net/browse/VTTER-166) Talents | Backlog | Universal card-quality talent list; possible second Silvertongue sleeve slot | Add a note |
| [VTTER-186](https://morris-heap.atlassian.net/browse/VTTER-186), [VTTER-178](https://morris-heap.atlassian.net/browse/VTTER-178) Sparks, weapons | Backlog | Spark die ladder (d4 to 2d8) | Add a note |
| [VTTER-13](https://morris-heap.atlassian.net/browse/VTTER-13), [VTTER-14](https://morris-heap.atlassian.net/browse/VTTER-14) Playtests | To Do | Paper playtests are set up for v0.30 | Ask Cameron which version they use |

[VTTER-203](https://morris-heap.atlassian.net/browse/VTTER-203) is Done as a duplicate of VTTER-202, but its rebalance never landed in `main`: use VTTER-202.

**Caveats**

- **Balance:** VTTER-202 found the Pocketwarden adventure succeeds 95–100% of the time, and that foe Grit and damage are the levers, not accuracy. Cards, combos and chips add hero power, so they won't fix that alone. Model them, then rebalance foes.
- **Original content only:** no other game's names or terms. Never use Deadlands, Savage Worlds, Legend chip, fate chip, Pack Tactics, Level Headed, Quick Draw, Armor Class or D&D.
- **Ask Cameron before deciding:** what one card buys (only the Action, or the Action, Fast action, Move and Reaction); all in versus the Clash Last Resort; which rules version paper playtests use; and every converted foe damage number (show the table for approval).
