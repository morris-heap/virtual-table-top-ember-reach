# Emberreach rules, read end to end (VTTER-314)

*2026-12-25. Read as one game: core rules v0.40, Spark Catalogue v0.6, GM guide v0.14, the lore primer, the README, the
character sheet, the v0.32 playtest packet and Emberreach's own text in `data/gamesets/emberreach/`. Where the rules didn't say,
the table says what the app does.*

Each finding is **fixed** in core rules v0.41 (wording only, no rule changed), **decided** by Cameron and in core rules v0.42, or
**owned** by a ticket.

## Rule changes Cameron approved

Cameron approved all ten on 2026-12-25. They are in core rules v0.42, Spark Catalogue v0.8 and the app
([decision](../decisions/2026-12-25-ten-rule-gaps.md)). "Now" in the table means before that.

| # | Where | Problem | Answer | What it changes |
|---|---|---|---|---|
| 1 | §4, §9 | §9 gives a caster a talent **or** a spell each level. §4 gives everyone a talent each level, and §4.3 and §4.4 give casters a spell as well. The app gives both | Casters get **both** | §9's wording only. The app stays as it is |
| 2 | §6.1, §6.6 | A death roll comes at the start of each of your turns, and each card is a turn. A Down hero with a good hand rolls up to 3 times a round, so lucky draws kill faster | One death roll a **round** | At Spirit +1 a roll fails 40% of the time, so three failures take about 7.5 rolls: about 4 rounds now, about 7.5 after |
| 3 | §2.5, §4.8, §5.3 | Foes sometimes make a Test (to escape a Grab or a *Binding Glyph*), but in Storyteller style the GM rolls nothing. *Binding Glyph* doesn't name an Attribute | A player rolls for the foe, as they do for its hand. *Binding Glyph* is a **Might** Test | A Grubbin (Might 0) breaks a DC 12 Glyph 45% of the time |
| 4 | §6.2, §6.9 | Hiding has no roll of its own, and "Foes must find you first (Notice vs your Stealth)" has foes rolling | Hide is a **Stealth Test** vs 10 + the highest Wits among the foes. If a foe spends its Action searching, roll again | Stealth +4 against a Grubbin (DC 11) hides 70% of the time. The app hides you with no roll today |
| 5 | §5.1, §6.4 | "Every critical doubles damage", but §5 never says so for a spell, and the app doesn't double it | A natural 20 on a damaging spell doubles its damage. A Strong success on a spell adds no die | *Ember Bolt* gains about 0.3 damage a cast |
| 6 | §6.13 | A villain in a Clash Stokes when the hero misses a dodge by 5. A foe's Strong success is a miss by 6 (§6.5) | Use the Strong success, a miss by 6 | One number to remember. A villain Stokes this way 5 points less often |
| 7 | §8.5 | A Forced pace leaves each hero with "1 Peril until a long rest", without saying on what | A Peril on every Test until a long rest | Wording |
| 8 | Sparks: *Erasure* (Null) | The foe "makes a Spark Test against your Defense". Foes have no Sparks, and heroes have no Defense in Storyteller style | You make a Spark Test vs its Defense. On a hit it's taken; on a miss it's thrown to the next zone and falls Prone | The same two results, with the hero rolling |
| 9 | Sparks: *Pour* (Soup), *Rend* (Gnaw) | They lower a foe's Dodge. Foes have Defense, not Dodge | *Pour*: −2 Defense. *Rend*: −1 Defense | To hit goes up 10 and 5 points |
| 10 | Sparks, §5.4 | One name for two things: *Second Wind* (Riptide, Overdrive), *Blink* (spell, Null), *Rekindle* (spell, Rebirth), *Flare* (spending Heat, Rebirth, Backlash). *Momentum* (Overdrive) is also the old name of Heat | Rename the Spark's or the Backlash's: *Push On*, *Safekeeping*, *Pass the Flame*, *Flashover*, *Burst*, *Follow Through* | Names only. Saved sheets need no change, because they store the Spark and not its entries |

## Fixed in this change

| Where | Problem | Fix |
|---|---|---|
| README | Told a second origin story: a cracked Sun Forge, with embers falling from the sky | Rewritten to match the primer and §3: an Ember is a rare soul tied to the Reach. The app's front page was already changed (VTTER-321) |
| README, CLAUDE.md, packet | Said the app still follows v0.9 | Says what the app plays and what the GM still does by hand |
| README | Called the GM the "Warden of Tales", a name used nowhere else, in a game with a Pocketwarden | Removed |
| Core rules, primer | "Reach" was the hidden dimension, the world and a distance. "Ember" was a soul, a number and a deck | New §1.1 *Words to know* gives each word one meaning. "The Reach" is the dimension, "Reach" with no "the" is the distance, and the text no longer uses either for the world |
| Core rules | Island heart, Wayflame, Tether, Reach node, Reach-scar, Complication and scene were used and never explained | Defined in §1.1 |
| Primer | Called Heat something the party builds together | Already fixed on `main` with VTTER-315 |
| Primer | Called its Sparks drafts, and left Foulwind's cost to be decided | Points at the Spark Catalogue, and gives the cost |
| §3.2 | The Stoneborn's extra Wound slot was only in §3.5 | Added to their entry |
| §3.5 | Speed was "2 zones / 10 m", while §6.3 makes 2 zones far more than 10 m | Speed is 2 zones |
| §4.4 | Unclear if *Mend Wounds* is one of a Flamekeeper's 3 spells | It is, as in the app |
| §4.2, §4.9 | "Critical range" was never explained | Explained in §6.4 |
| §5.1 | Didn't say what a spell with no DC needs, how a zone spell rolls, or that *Blink* costs a Reaction and not an Action | Says so, as the app plays |
| §6.1, §6.13 | Named rules that no longer exist: Heroes' Phase, Foes' Phase, Last Resort | Removed |
| §6.2 | Disengage was missing, and Dash, Hide and Ready were never explained | A table of the basic actions. The Fast action now lists Spark Tricks and calling a Clash |
| §6.6 | Didn't say that getting up leaves your Wound slots full | Says the next Wound puts you Down again, as the app plays |
| §8.1, §8.5 | A travel day with a night outdoors could be read as two Supply rolls | One roll |
| §8.2 | "Roll Grit dice", which don't exist | You recover half your max Grit, as in the packet and the app |
| §6.1, §9 | Card talents, Calling Mastery and Legend were promised for versions long past | Marked as not written, with their tickets |
| GM guide | Allies acted "on that hero's turn", but a hero may have several | On one of that hero's cards each round, as in §6.10 |
| Spark Catalogue | The budget check called cold Uncommon and loud noise Common, against its own list | Swapped. Every effect is still within budget |
| Packet | Said most Sparks aren't written, and gave each hero one Trick in a few words | Each hero's page prints both Tricks in full |
| Packet | Corrected the costs of Soup and Gnaw, and "rats", which are now Bloatmice | Match the catalogue and the bestiary |
| Character sheet | No place for Oathbreaks, a Grudge, Bad Blood, or a Spark's cost and counter | Added, which settles an open question |
| Open questions | One long list | Sorted into what blocks play and what can wait |

## Owned by other tickets

| Finding | Ticket |
|---|---|
| Calling Mastery (level 4) and Legend (level 10) aren't written | VTTER-7 |
| Talents past the first six, and the list of card talents | VTTER-8 |
| "Hero" in the rules and the packet | VTTER-254 |
| *Unbreakable* is an Anchor talent and a Mythic chip option, and "Legend" is a feature and a chip option | VTTER-247 for Legend. *Unbreakable* can be settled with it |
| App text that lags the rules: the Familiar is an "ember-spirit", *Iron Oath* leaves out "and unbroken", *Opening* leaves out "this round", Speed says 10 m, the Stoneborn trait leaves out the Wound slot | VTTER-183 |
| Two pre-made heroes' Oaths: Corrin's "Reach wolves" are now Skiphounds, and Tamsin's "every hearth of the Reach" uses the Reach for the world | VTTER-183, because the app's copy has to change with the packet |
| No price list for weapons and armor, though the hearth-town's Smithy sells them | VTTER-169 |
| How sleeves and interrupts work may change | VTTER-265 |
| Rolled Spark tables have 3 of 20 results | Open question *More Sparks* |

## Left as it is

- **"Reach" as a distance.** Renaming it, to "Close" for example, would touch every stat block, the app and saved maps. With "the Reach"
  kept for the dimension, a sentence can always be read one way.
- **Bosses, combos and the chip odds.** They hold together as rules. Whether they're fun is for VTTER-6 and VTTER-13.
