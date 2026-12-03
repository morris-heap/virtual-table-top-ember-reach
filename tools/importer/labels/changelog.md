# Rating changes after the spot-checks

Newest first. The reasons are in [the results](../../../docs/object-model/rule-format-results.md#after-the-spot-check).

## Spot-check round 3 (VTTER-150, 2026-12-03)

The fixes for all 14 of round 3's disagreements. Each keeps its round 3 mark, which measured it as delivered. A rule
that needs class levels and progression (VTTER-147) is rated `grant`, as design round 2, section 3.5 rates progression
rules until features can be granted from it. D&D gained
basic `attune` and `end-attunement` actions in `labels/gamesets/dnd-srd-5.2.1.json` (a Short Rest with the item, at
most three), so an item's `attuned` has a rule that sets it. `subclass` is now read by a sampled rule, so its
`readBy` is gone: 15 remain.

| Record | Before | After | Why |
|---|---|---|---|
| dnd-srd-5.2.1 class-features `0e616cd1` | `full` | `partial` (grant) | Labeling. The Fiend subclass is now checked; the spells come at Warlock levels, which need class levels and progression (VTTER-147). |
| dnd-srd-5.2.1 class-features `0912c93b` | `partial` (spatial, roll-change) | `partial` (spatial, grant) | Format, off the sheet. The die growing with Bard level needs class levels and progression (VTTER-147), the same gap as the Fiend spells; its size is no longer the reason. |
| emberreach magic `1ab899b6` | `full` | `partial` (parameter) | Labeling. Strain costs 1 Grit per Ember spent, but nothing hands the handler what the cast paid (Twinned's extra included), so it reads the spell's base Ember. |
| dnd-srd-5.2.1 feats `6ae1e848` | `partial` (rule-change, parameter, roll-change) | `partial` (rule-change, parameter) | Format. Overwhelming Strike reads `.natural` on an attack roll, and deals the increased score as damage through a condition that carries which ability it was. |
| emberreach foes `1d6ebf4e` | `partial` (parameter, spatial, grant) | `partial` (spatial, grant) | Format. The breath's fire type goes in `with`. |

| Record | Cause | Why |
|---|---|---|
| dnd-srd-5.2.1 glossary `36706f28` | Format | The Line is a row of the `areas` table, as the other shapes are. |
| dnd-srd-5.2.1 magic-items `04e2f0dd` | Format | Sovereign Glue's ounces are its jar's `usesLeft`, a live instance with no default and no cap, since the source gives none; finding it sets them, and spreading pays one. |
| blades-in-the-dark-srd downtime-and-crew `064e69ef` | Labeling | The GM answers two questions, weakness and defenses, so a plan can take +1d and -1d together. |
| dnd-srd-5.2.1 magic-items `02804d53` | Labeling | Frost Brand's own instance takes the action when it is drawn, and only if attuned, which the new `attune` action sets. Any other drawn item no longer counts. |
| dnd-srd-5.2.1 spells `06191d0e` | Labeling | The Sphere grows 20 feet for each slot level above 1; the note is current. |
| dnd-srd-5.2.1 spells `08b7d9a4` | Labeling | Casting makes the first attack, so it no longer takes a second Action. |
| dnd-srd-5.2.1 glossary `105540ee` | Labeling | The knowledge table gains Arcana and History. |
| blades-in-the-dark-srd downtime-and-crew `04134d10` | Format | An empty pool is the pool's `zero`, not a second check. |
| dungeon-world-data equipment `0b1485ce` | Labeling | The pipeleaf's 6 uses are its `items` row's `maxUses`, so the instance starts with them. |
| emberreach gear-and-story `24c0d7ad` | Labeling | Heavy armor sets `armorDodge`, which `dodge` already adds, instead of adding +3 again; taking it off ends the Bane and clears it. |

## Before spot-check round 3 (VTTER-150, 2026-12-03)

Format changes, not labeling errors: these records were still written in shapes VTTER-132 replaced, or rated
`roll-change` for what the format now writes. None is on the round 3 sheet; the sampled records in the same shapes
(`36706f28`, `04e2f0dd`, `04134d10`, `1d6ebf4e`) are left as delivered until they are marked. The D&D `areas` table
gained `creatorMayInclude` and `movesWithOrigin`, and Dungeon World gained a `damage` roll type and each character's
`damageDie`, so nothing the old shapes held is lost.

| Record | Before | After | Why |
|---|---|---|---|
| dungeon-world-data moves `306de0c7` | `partial` (roll-change, interrupt) | `partial` (parameter) | Rerolling a damage roll already made is an off-turn action on `rolled:damage` that sets the roll (VTTER-131). Rerolling someone else's needs their damage die, which the roll doesn't hand over. |
| emberreach callings `0c07e387` | `partial` (roll-change, rule-change) | `partial` (rule-change) | Riposte rolls the weapon's die from the weapons table (`weapon.damageDie`) on a dodge's Strong success; it was left unwritten because the die was a Property. |

| Record | Why |
|---|---|
| dnd-srd-5.2.1 glossary `09e11797`, `133d551b`, `19123f1b` | Cone, Emanation and Cylinder are rows of the `areas` table in its shared columns, not an `areas-of-effect` table of their own. Section 3.3. |
| dnd-srd-5.2.1 magic-items `0a32602b` | Placing the Bag of Holding in another extradimensional space is a Utilize action whose 10-foot-radius Sphere is an `area`. |
| dnd-srd-5.2.1 class-features `0912c93b` | Wording: the die growing with Bard level reads the class progression (VTTER-147); the die's size is no longer the reason. Its gap moved from `roll-change` to `grant` after round 3 (above). |
| dungeon-world-data equipment `00c1df98` | The bag's uses belong to the item you carry, a live instance with its 5 uses as `maxUses`; +1 is to any move's roll (`trait:move`). Section 3.11. |
| dungeon-world-data moves `072b0bc8` | Make Camp pays a use of the ration you carry, a live instance, not a `rations` Property. Section 3.11. |

## Shared definitions (VTTER-132, 2026-12-03)

Format changes, not labeling errors: each game now defines once what its rules read
([`labels/shared/`](shared/), design round 2, section 3), and a name nothing defines, an effect nothing starts and a
Property nothing reads are errors. Records were rewritten to read the shared names, to start each effect, and to reach
clocks and items as live instances. An action added only so an effect has something to start it carries `added`, the
source rule it comes from and its rating. Properties read only by a rule outside the sample are listed with `readBy` in
the shared file (`npm run rules -- report` lists both).

**The 23 actions added to start an effect.** Each is an action the source rule itself names; its locator is under
`added` in the record. Locators are shortened: Blades `md/` is `sources/blades-in-the-dark-srd/md/`, D&D `plain.txt`
is `sources/dnd-srd-5.2.1/plain.txt`, Dungeon World `#moves.` is `sources/dungeon-world-data/repo/json/game_data_basic.json#moves.`,
and Emberreach is `../../rules/core-rules.md#Emberreach — Core Rules (v0.4) > 4. Callings > `.

| Record | Action | Source locator | Why |
|---|---|---|---|
| blades core-procedures `0110039b` | `serious-complication` | `md/consequences-harm.md#Complication/3` | The GM fills a clock for a serious complication; nothing started the fill |
| blades core-procedures `03de03d9` | `set-up` | `md/teamwork.md#Teamwork > Set up/1` | Performing a setup action starts the setup benefit |
| blades core-procedures `09648171` | `plan-score` | `md/core-system.md#The Game Structure/2` | Choosing target and plan starts the engagement and the score |
| blades core-procedures `0dea84a3` | `take-bonus-die` | `md/action-roll.md#5. Add Bonus Dice/3` | Pushing yourself or taking a Devil's Bargain is the player's choice |
| blades core-procedures `161801bb` | `fortune-roll` | `md/fortune-roll.md#/11` | The GM makes the fortune roll |
| blades core-procedures `1762a2c5` | `action-roll` | `md/core-system.md#Rolling the Dice/9` | Attempting a dangerous action is the action roll |
| blades core-procedures `1909ab4f` | `choose-action` | `md/action-roll.md#/5` | The player chooses the action rating |
| blades core-procedures `1f633902` | `resist` | `md/resistance-armor.md#Resistance Roll/2` | Resisting a consequence is the player's choice |
| blades downtime-and-crew `064e69ef` | `judge-plan` | `md/planning-engagement.md#Engagement Roll > Major Advantages / Disadvantages/2` | The GM weighs the plan before the engagement roll |
| blades downtime-and-crew `0c320d47` | `indulge-vice` | `md/downtime-activities.md#Indulge vice/1` | Indulging your vice is a downtime activity |
| dnd spells `00709338` | `leave-stone` | `plain.txt#Meld into Stone` | You use 5 feet of movement to leave the stone |
| dnd class-features `0897a452` | `spot-message` | `plain.txt#Level 1: Druidic` | Another creature's DC 15 Investigation check spots the message |
| dnd monster-traits `009f24fe` | `repulsion-breath` | `plain.txt#Repulsion Breath` | The dragon's action, with its Cone |
| dnd monster-traits `00acb317` | `arcane-prowl` | `plain.txt#Arcane Prowl` | A Legendary Action, right after another creature's turn |
| dnd monster-traits `01598f3b` | `multiattack` | `plain.txt#Multiattack` | The golem's Multiattack is its action |
| dnd monster-traits `016e4ed6` | `illusory-appearance` | `plain.txt#Illusory Appearance` | The hag casts the spell as its action |
| dungeon-world moves `13fc3061` | `unleash-performance` | `#moves.it_goes_to_eleven` | The crazed performance is the move's trigger |
| dungeon-world moves `17c14774` | `dedicate-victory` | `#moves.reaper` | Dedicating your victory is the move's trigger |
| dungeon-world moves `1b0c43b3` | `cast-a-spell` | `#moves.cast_a_spell_cleric` | Unleashing a granted spell is the move's trigger |
| dungeon-world moves `23f70b9e` | `hunt-and-track` | `#moves.hunt_and_track` | Following a trail is the move's trigger |
| dungeon-world moves `29f220eb` | `speak-the-promise` | `#moves.exterminatus` | Speaking your promise is the move's trigger |
| dungeon-world moves `2eb07c31` | `counterspell` | `#moves.counterspell` | Countering a spell that comes at you, off your turn |
| emberreach callings `6a010857` | `mark-quarry` | `4.5 Pathfinder: the hunter-scout/3` | Marking one foe per scene; its cost is not written |

### Blades in the Dark

The crew group moved to the shared file, where `rep` names its reader. Clocks are live instances of a clock kind, and a
complication's ticks come from one table of severities.

| Record | Before | After | Why |
|---|---|---|---|
| core-procedures `024e266f` | `partial` (judgment, narrative-outcome) | `manual` (judgment, entity) | Making a mission clock makes a new live instance, which no step does; the row it added to a `clocks` Property was not a clock. |
| core-procedures `153b8b91` | `partial` (judgment, narrative-outcome) | `manual` (judgment, entity) | Starting a long-term project makes a new clock, as above. |
| core-procedures `1a169352` | `partial` (judgment, narrative-outcome) | `partial` (judgment, narrative-outcome, choice) | The GM ticks a chosen faction clock, not a single `factionClock` Property; ticking several at once is a choice of many. Section 3.10, round 2 #9. |
| downtime-and-crew `0695dfa5` | `partial` (choice) | `partial` (choice, narrative-outcome) | No rule reads the crew's reputation, so it is the answer to a question, not a value to store. |

These records changed only their rule. **Added** marks an action added to start an effect; its source rule is the
record's own.

| Record | Why |
|---|---|
| abilities `05940477` | Whether the job stayed quiet is the GM's answer, not a `payoff.quiet` value nothing defined. |
| abilities `1573121a`, `39592bfc` | The action being rolled is `chosenAction`, and fear is the `afraid` Property (`frightened` was a second name for it). |
| abilities `23ad5f83`, `319a5f60` | Protecting a teammate, gathering information about threats and posing as citizens are Properties a person sets, not fields of a test nothing defined. |
| abilities `2d10661f`, downtime-and-crew `02a3c377` | The healing clock is a live clock instance the player picks, not a `healingClock` Property. |
| core-procedures `0110039b` | **Added** `serious-complication`: the GM fills a chosen clock by the serious row of the complications table. Section 3.10, round 2 #5. |
| core-procedures `03de03d9` | **Added** `set-up`: the setup action starts the setup effect; the benefit still goes to the teammate. Round 2 #25. |
| core-procedures `09648171` | **Added** `plan-score`: choosing the target and plan starts the score. |
| core-procedures `0dea84a3` | **Added** `take-bonus-die`: pushing yourself or a Devil's Bargain is a choice the player takes. |
| core-procedures `1136816e` | The worst outcome is picked from the action roll as it is rolled, not by a second roll nothing started. |
| core-procedures `161801bb` | **Added** `fortune-roll`: the GM makes the fortune roll. |
| core-procedures `1762a2c5` | **Added** `action-roll`: attempting a dangerous action is the action roll. |
| core-procedures `1909ab4f` | **Added** `choose-action`: the player chooses the action; its rating is read from the character (`lookup(self, …)`), not a `ratings` table, and is a local value. |
| core-procedures `1f633902` | **Added** `resist`: resisting a consequence is the player's choice. |
| downtime-and-crew `02f4a789` | Recording the coin happens on payoff and adds the score's `payoff` to the crew. |
| downtime-and-crew `04134d10` | The entanglement roll happens once heat is set; the entanglement is the answer, a local value. |
| downtime-and-crew `064e69ef` | **Added** `judge-plan`: the GM weighs the plan's detail before the engagement roll. |
| downtime-and-crew `0c320d47` | **Added** `indulge-vice`: indulging your vice is a downtime activity. |
| downtime-and-crew `0c9d65ba` | The coin raises the crafted item's quality, the game's `craftedQuality`, not the `quality` formula of another rule. |

### D&D SRD 5.2.1

The generic `d20-test` gave way to named checks with traits (`ranged-spell-attack`, `dex-save`, `ability-check`,
`monster-attack` and so on, all with the `d20-test` trait), so a rule that changes every D20 Test reads
`trait:d20-test`, and Bane reads `trait:attack` and `trait:save`. A save's DC and an ability check's bonus are local
values the rule binds before the roll (`dc`, `bonus`). Derived stats (`spellDc`, `<ability>Save`, `weaponAttack`) are
formula Properties of the creature, read as `actor.spellDc`. Areas, weapons, hazards and items are shared tables.

| Record | Before | After | Why |
|---|---|---|---|
| glossary `105540ee` | `partial` (narrative-outcome) | `partial` (narrative-outcome, judgment) | The Study check is now an ability check against a DC the GM picks from the typical DCs, which is the GM's call. |
| monster-traits `009f24fe` | `partial` (spatial) | `partial` (spatial, repeat) | Repulsion Breath is a Strength save against DC 23 for each creature in a 30-foot Cone, so repeating it for each is a gap. Round 2 #7. |

| Record | Why |
|---|---|
| spells `0016e24a` | Ice Knife's shard is `ranged-spell-attack` and its burst `dex-save` against the caster's DC; the two damage types are separate values. Round 2 #2. |
| spells `011c4b62`, `04bf3414`, `0643d464` | Saves are named checks against the caster's DC. Bane's penalty applies to attack rolls and saves by trait. Prismatic Spray's Cone is an area. |
| spells `016bb83c` | Contagion's Disadvantage is on the chosen ability's named save, read from the condition's own values. Round 2 #17. |
| spells `01cfc543` | The spell level is a value the light carries, not a `celestialLevel` Property; bathing a creature is a handler of the light. The Cylinder is an area. |
| spells `05f94e5b`, `06191d0e` | Sleep's DC is a value the drowsy condition carries, not a `sleepDc` Property. Both Spheres are areas. |
| spells `0732eb9b` | The first save is a named check; seeing through the phantasm and its damage are handlers of the phantasm, on the target's Study and on the caster's turns. |
| spells `07f30083`, `08b7d9a4` | The attacks are `ranged-spell-attack` and `melee-spell-attack`. |
| spells `00709338` | **Added** `leave-stone`: leaving costs 5 feet of movement. Hearing is the `listening` Property, not a field of a test. |
| glossary `35f2a68f` | Falling reads the hazards table's falling row; landing in liquid is an ability check against DC 15. Round 2 #15, section 3.9. |
| class-features `0897a452` | **Added** `spot-message`: another creature's DC 15 Investigation check spots a Druidic message. |
| class-features `0912c93b`, feats `6055e49f` | They change any D20 Test, so they act on `rolled:trait:d20-test`. |
| class-features `0a447571` | Dark One's Own Luck works on an ability check or a save, so it is one action for each trait. |
| class-features `0c25580e` | The `slotsSpent` counter was something no rule read; regaining slots is the spellcasting rule's. |
| class-features `0177abb0`, `0397edd0` | The feats taken are the creature's `featsTaken`, apart from the `feats` table. |
| class-features `0578ba85` | The Favored Enemy column is the creature's `favoredEnemy`. |
| class-features `0a222271`, feats `10acc47c`, magic-items `02804d53` | The damage type is the creature's `damageType`. Frost Brand reads whether the drawn item is attuned. |
| magic-items `063b05a3`, `0a847500` | Attunement and charges belong to the item you hold, a live instance. Round 2 section 3.11. |
| feats `1deacf4e`, `462ebe5c` | The ability modifier is the weapon's (`weaponMod`), and the weapon's properties are columns of the weapons table. Section 3.4. |
| monster-traits `00acb317` | **Added** `arcane-prowl`: a Legendary Action taken right after another creature's turn. |
| monster-traits `01598f3b` | **Added** `multiattack`: the golem's Multiattack is its action. |
| monster-traits `016e4ed6` | **Added** `illusory-appearance`: the hag casts the spell as its action. |
| monster-traits `009f24fe` | **Added** `repulsion-breath`: the dragon's action, with its Cone. |
| monster-traits `0163166e` | The Claw is a `monster-attack` with the stat block's bonus. |

### Dungeon World

Hack and Slash and Volley are named attack checks; every move's roll carries the `move` trait, so "+1 forward" reads
`trait:move`. "Roll+Int" adds the Int modifier (`intMod`): this source has no table from score to modifier, so each
modifier is its own Property. The basic Hack and Slash and Spout Lore actions start their records' effects. A
condition carries the foe it is about, instead of a `sworn` or `scentId` Property. No rating changed.

| Record | Why |
|---|---|
| moves `0b00fb0d`, `1dab6aa0` | Roll+stat adds the stat's modifier. Spout Lore is started by the basic action. |
| moves `2d23e5a7`, `0f95d871` | Hack and Slash rolls its named check; Superior Warrior acts on that roll's total of 12 or more. |
| moves `13fc3061` | **Added** `unleash-performance`: the crazed performance is the move's trigger. |
| moves `1b0c43b3` | **Added** `cast-a-spell`; the revoked spell is the one being cast (`castingSpell`). |
| moves `23f70b9e` | **Added** `hunt-and-track`: following a trail is the move's trigger. |
| moves `2eb07c31` | **Added** `counterspell`, taken off your turn when a spell comes at you; the staked spell is chosen first and lost on a 7–9. |
| moves `29f220eb` | **Added** `speak-the-promise`: the vow carries its foe. |
| moves `17c14774` | **Added** `dedicate-victory`; +1 forward reads `trait:move`. |
| moves `215f2420`, `13e17cca` | +1 forward reads `trait:move`; acting on the answer starts when you see divine magic; who set the watch is `setTheWatch`. |
| moves `331c213c` | The scent is a condition that carries its foe. |
| moves `080fcc54`, `3584d015` | Two weapons is the `twoWeapons` Property; a thrown weapon is your `weapon`. |
| moves `0fc276a5`, `241cbbe1` | No rule reads the lore subject or the deity's domain, so they are answers, not stored values. |
| moves `2345ce32` | The move taken is one of your `knownMoves`. |
| equipment `0b1485ce` | The pipeleaf's uses belong to the item you carry, a live instance; the partner is the target. Section 3.11. |

### Emberreach

Our own work, so no `readBy`: every Property a rule writes has a real reader. The attack, spell and dodge Tests are
named checks; the attack and spell Tests read the level-5 `attackBonus` and `spellBonus`, and a Test reads the
attribute and skill it uses (`attributeValue`, `skillRank`), so every attribute and skill rank has a reader. The
Test's kind, skill, use and target are the hero's `testKind`, `testSkill`, `testUse` and `testAgainst`. Every number
in `labels/shared/emberreach.json` points at the `/data` value it copies.

| Record | Before | After | Why |
|---|---|---|---|
| combat `251f81e3` | `partial` (roll-change) | `full` | Damage rolls the weapon's die from the weapons table and adds the weapon's attribute. Round 2 #20, section 3.4. |
| combat `3a3a801a` | `partial` (roll-change) | `full` | A Triumph deals the weapon's highest face, a column of the weapons table, plus its attribute. Section 3.4. |

| Record | Why |
|---|---|
| core `454b759c` | The Boon die is added to a Test as it is rolled, instead of a `test.bonus` nothing defined. |
| core `5518236d`, callings `8d28a5d8` | The Human's extra talent is `extraTalents`, which the talent count reads; a skill rank is a row of `skillRanks`. |
| core `08e671b9`, `13e5d55e` | The Test adds the attribute and skill rank it uses. |
| callings `895de823`, `94a2e27f` | Wide Palate's minerals are `extraMinerals`, which the minerals known read; the talent chosen is `chosenTalent`. Crucible starts the swallow and the mineral's power. |
| callings `2423ff55` | Swallowing replaces the held mineral of the same Vein, handed the mineral by Crucible. |
| callings `1dbfd881` | Burning Out is the `burn-out-one` effect that costs overdraw, and the missing Ember is its `amount`. |
| callings `6a010857` | **Added** `mark-quarry`: marking one foe per scene; the quarry is the target itself. |
| magic `112cbec8` | A spell Fumble rolls on the Backlash table, which picks Flare, Drain or Scar. |
| magic `1ab899b6`, combat `4689d115`, `3321bd34` | Strain, a Strong success's Momentum and a dodge Fumble act on the named Test as it is rolled. |
| magic `6d2b854c` | The spell Test adds the casting attribute's value, not its name. |
| callings `0c3205ed`, `22bb8a1d`, `58a9df95`, `60046294`, `6280df80`, combat `40189242` | The Test's kind, skill, use and target are the hero's Properties; the taunter is the actor itself. |
| gear-and-story `24c0d7ad` | Heavy armor's Bane starts when the armor is put on. |
| gear-and-story `28f1e1f1` | The bandages' uses belong to the item you carry, a live instance. Round 2 #3, section 3.11. |

## A crew is a Group (VTTER-132, 2026-12-03)

Format change, not labeling errors: the [2026-12-03 decision](../../../docs/decisions/2026-12-03-groups.md) gave a
crew its own Properties. `labels/gamesets/blades-in-the-dark-srd.json` declares the `crew` group (coin, heat, rep,
reputation, tier, wanted). Every Blades step that wrote a crew stat to `game` or to `self` now writes to
`group:crew`, and every read of one is `crew.<name>`. Phase, plan and the clocks stay on `game`. No rating changed.

| Record | Change |
|---|---|
| abilities `05940477` | rep goes to the crew; reads `crew.heat` |
| abilities `319a5f60` | heat goes to the crew, not `game`; reads `crew.heat` |
| abilities `4ff00442` | wanted is capped on the crew; reads `crew.wanted` |
| core-procedures `0dfd3e5b` | quality reads `crew.tier` |
| downtime-and-crew `0252f92a` | pays `crew.coin`, priced at `crew.tier` |
| downtime-and-crew `02f4a789` | payoff coin goes to the crew, not `game` (round 2, #24) |
| downtime-and-crew `04134d10` | the entanglement roll reads `crew.wanted` and `crew.heat` |
| downtime-and-crew `0695dfa5` | reputation is set on the crew |

## The format settled (VTTER-131, 2026-12-03)

Format changes, not labeling errors: the [2026-12-03 decision](../../../docs/decisions/2026-12-03-gameset-effect-rules.md)
settled the format, and the checker now refuses a cost spent by hand, a slot kept by hand and a priced row with no
action. Every record that broke a new rule was rewritten, as were the records a new construct (`rolled:`, a filtered
`ask`, a condition's own values, `zero` on a dice pool) can now write. The actions these records grant moved out of
`labels/gamesets/emberreach.json` into the records (21 of them), and Blades gained `fortune`, `engagement` and `healing`
dice pools.

| Record | Before | After | Why |
|---|---|---|---|
| dnd-srd-5.2.1 class-features `052477ef` | `partial` (choice, rule-change) | `partial` (rule-change) | The Action and the once-per-Long-Rest flag were kept by hand; they are the action's cost and limit, and the spell is a filtered choice. |
| dnd-srd-5.2.1 class-features `0578ba85` | `partial` (rule-change) | `full` | The free casts were a counter nothing spent; casting Hunter's Mark that way is its own action that pays a free use instead of a slot, so rule-change closes. |
| dnd-srd-5.2.1 class-features `0912c93b` | `partial` (spatial, interrupt, roll-change) | `partial` (spatial, roll-change) | The Bonus Action and the use were spent by hand. Adding the die after a failed D20 Test is written with rolled:, so interrupt closes. Round 2, #16. |
| dnd-srd-5.2.1 class-features `0a447571` | `partial` (interrupt) | `full` | Adding the die after seeing the roll is an action on rolled:, so interrupt closes; the uses are its cost, not a hand-spent count. |
| dnd-srd-5.2.1 feats `10acc47c` | `partial` (spatial, modifier) | `partial` (spatial) | The Bonus Action was spent by hand; Merge with Shadows is an action. The resistance can be written as a modifier, so the modifier gap closes. |
| dnd-srd-5.2.1 feats `6055e49f` | `partial` (interrupt, spatial) | `partial` (spatial) | Changing the roll after the result is an action on rolled:, so interrupt closes; the once-per flag is a use restored by Initiative and rests. Round 2, #14. |
| dnd-srd-5.2.1 glossary `35f2a68f` | `partial` (interrupt) | `partial` (spatial) | Landing well in liquid is a Reaction on rolled:fall-damage, so interrupt closes; falling into liquid is position. Round 2, #15 and section 3.9. |
| dnd-srd-5.2.1 magic-items `02804d53` | `partial` (parameter, modifier, spatial, narrative-outcome) | `partial` (parameter, spatial, narrative-outcome) | Holding the weapon starts when you draw it, and the fire resistance is a modifier, so the modifier gap closes. |
| dungeon-world-data moves `3194f2d9` | `partial` (choice) | `full` | The XP was spent by hand; levelling is a downtime action that pays it. The new move and spell are filtered choices from the class lists, so choice closes. |
| emberreach callings `0c3205ed` | `partial` (interrupt, rule-change, spatial, grant, cost) | `partial` (interrupt, spatial, grant) | Taunt's cost and Unbreakable's once-per-rest limit were not written; they are actions. Taunt's choice is a Bane on attacks at anyone but the taunter, carried by the condition, so rule-change and cost close. |
| emberreach callings `6280df80` | `partial` (roll-change, rule-change, spatial, entity, repeat) | `partial` (rule-change, spatial, entity, repeat) | Ember Shield paid by hand; it is an action. Overchannel's extra spell die is one more die of the spell's own damage roll, so roll-change closes. |
| emberreach callings `895de823` | `partial` (interrupt, choice, spatial, grant) | `partial` (spatial, grant) | Quick Swallow and Shared Dose had costs and no action, and Last Spark was an effect nothing started; they are actions, and the minerals are filtered choices, so interrupt and choice close. |
| emberreach callings `94a2e27f` | `partial` (choice) | `full` | Crucible paid Ember and kept its once-a-turn flag by hand; it is an action with a limit, and the mineral is a filtered choice from those the Hero knows. |

13 ratings changed. These records changed only their rule:

| Record | Why |
|---|---|
| blades-in-the-dark-srd abilities `08f7cb05` | The special armor box was a flag checked by hand; it is a use the action pays, restored at downtime. |
| blades-in-the-dark-srd abilities `1573121a` | +1d is one more die in the action roll's pool, so it modifies the action roll when you Command. |
| blades-in-the-dark-srd abilities `20b473f8` | The special armor box was a flag checked by hand; it is a use the action pays. |
| blades-in-the-dark-srd abilities `2d10661f` | +1d is one more die in the healing pool, written as a die like every other Blades +1d. |
| blades-in-the-dark-srd abilities `319a5f60` | +1d is one more die in the action roll's pool, so it modifies the action roll when you Deceive. |
| blades-in-the-dark-srd abilities `39592bfc` | +1d is one more die in the action roll's pool, so it modifies the action roll when you Command. |
| blades-in-the-dark-srd downtime-and-crew `0252f92a` | The downtime activities and the coin were spent by hand; relocating is a downtime action that pays them, and the coin is the crew's. |
| blades-in-the-dark-srd downtime-and-crew `0c9d65ba` | The coin was spent by hand; raising the quality is an action that pays it. |
| dnd-srd-5.2.1 class-features `0a222271` | Focus Points were spent by hand behind a yes-or-no question; it is an action at the start of your turn that pays them. |
| dnd-srd-5.2.1 glossary `105540ee` | The Action was spent by hand; Study is an action that costs it. |
| dnd-srd-5.2.1 glossary `2cb305a6` | The Action was spent by hand; Utilize is an action that costs it. |
| dnd-srd-5.2.1 magic-items `04e2f0dd` | The Action and the ounce were spent by hand; applying the glue is a Utilize action that pays an ounce. |
| dnd-srd-5.2.1 magic-items `05be64b7` | Drinking a potion is a Bonus Action that uses the potion up (the SRD's rule for using a potion). Round 2, #30. |
| dnd-srd-5.2.1 magic-items `0873632f` | Drinking a potion is a Bonus Action that uses the potion up (the SRD's rule for using a potion). Round 2, #30. |
| dnd-srd-5.2.1 magic-items `0a32602b` | The Action was spent by hand; retrieving an item is a Utilize action. |
| dnd-srd-5.2.1 magic-items `0a847500` | The Action and the charge were spent by hand; using the wand is a Magic action that pays a charge. |
| dnd-srd-5.2.1 spells `016bb83c` | The condition carries its ability, DC and counts with `with` instead of writing them on the target, and Poisoned ends with it. Round 2, #17. |
| dungeon-world-data equipment `00c1df98` | A use was marked off by hand; consulting is an action that pays a use of the item. |
| dungeon-world-data equipment `0b1485ce` | Two uses were spent by hand, and who it was shared with was written on the creature; it is an action, and the condition carries its partner. |
| dungeon-world-data moves `072b0bc8` | The ration was spent by hand; making camp is a move that pays it. |
| dungeon-world-data moves `1b6f7475` | Balance was spent by hand; channelling is an action that pays it, once for each 1d4. |
| dungeon-world-data moves `1dab6aa0` | Hold was spent by hand; asking a question is an action that pays it, and the answer it asked for was never read. |
| emberreach callings `0c07e387` | Blooded and Battle Trance spent Ember by hand; they are actions with costs, and Blooded now adds its weapon die. Battle Trance adds an Action slot. Round 2, #11. |
| emberreach callings `22bb8a1d` | Volley had a cost and no action; it is an action. |
| emberreach callings `2423ff55` | Held minerals are `heldMinerals`, as in Crucible, apart from the table of minerals. |
| emberreach callings `58a9df95` | Inspire, Silver Song and Mockery paid Ember and a Reaction by hand; they are actions with their v0.5 costs. |
| emberreach callings `60046294` | Bulwark spent the Reaction by hand and asked a question the action itself answers; it is an action. |
| emberreach callings `888aec13` | A Deep mineral is an item: swallowing one is a Fast action that uses the dose up (core rules 4.7, v0.5). |
| emberreach callings `8d416e1e` | Sanctuary and Last Rites had costs and no action; they are actions. |
| emberreach combat `07d9de25` | Momentum was spent by hand; spending it is an action's cost. |
| emberreach combat `0d74759e` | Dread was spent by hand; the GM's spend is an action's cost. |
| emberreach combat `120c5e8e` | The Action was refreshed by hand; the economy refreshes it. Anything creative is an action that costs it. |
| emberreach combat `1b3d4ea5` | Dread and the once-per-Test flag were kept by hand; they are the action's cost and limit. |
| emberreach combat `1f24aeda` | The Move was counted and refreshed by hand; it is the economy's Move slot. |
| emberreach combat `2a195ddd` | Momentum was spent by hand; spending it is an action's cost. |
| emberreach combat `33fb4670` | The Reaction was refreshed by hand; the economy refreshes it. A readied action is a Reaction on its trigger. |
| emberreach combat `40189242` | Stunned changes the Action and Reaction slots, so it modifies them as slots. The record quotes v0.4, before the Fast action. |
| emberreach foes `1d6ebf4e` | The breath spent Dread by hand; it is the drake's action, paid with Dread. |
| emberreach gear-and-story `1f450c1c` | Buying Supply paid silver by hand; it is an action with a price. |
| emberreach gear-and-story `28f1e1f1` | The weapon is a setup choice (a column of options), and a bandage is an item use: a Fast action that pays a use and runs a reusable heal. Round 2, #3. |
| emberreach gear-and-story `40cb5baf` | The once-a-session flag was kept by hand; it is the action's limit. |
| emberreach magic `2bad40e9` | Casting spent the Action and the Ember by hand; it is an action with that cost. |

## Spot-check round 2 (2026-12-02)

Labeling errors only: records the format could already express and that were written wrong, in the 30 checked and
the same mistakes elsewhere in the 250. Records whose fix needs the round 2 design change later (VTTER-131, VTTER-132).
"First draft" shows a change to the rating against the first draft, made where that rating was just as wrong.

| Record | Before | After | First draft | Why |
|---|---|---|---|---|
| blades-in-the-dark-srd downtime-and-crew `0b76856c` | `partial` (judgment, narrative-outcome, choice) | `manual` (judgment, narrative-outcome, choice) | partial → manual | The options were made up and nothing read the answer. Round 2, #8. |
| dnd-srd-5.2.1 glossary `09e11797` | `manual` (spatial) | `partial` (spatial) | manual → partial | As the Cylinder (round 2, #13): a row of the areas-of-effect table. |
| dnd-srd-5.2.1 glossary `133d551b` | `manual` (spatial) | `partial` (spatial) | manual → partial | As the Cylinder (round 2, #13): a row of the areas-of-effect table. |
| dnd-srd-5.2.1 glossary `19123f1b` | `manual` (spatial) | `partial` (spatial) | manual → partial | A shape whose values fit columns is a row of the areas-of-effect table. Round 2, #13. |
| dnd-srd-5.2.1 glossary `36706f28` | `manual` (spatial) | `partial` (spatial) | manual → partial | As the Cylinder (round 2, #13): a row of the areas-of-effect table. |
| dungeon-world-data moves `13fc3061` | `partial` (spatial, entity, judgment) | `partial` (spatial, entity, judgment, narrative-outcome) |  | Drawing the foe's anger was an unread flag; it is story. |
| emberreach callings `4d1ae173` | `full` | `partial` (rule-change) | full → partial | Nothing reads `held`: the Crucible action is resolved by a person. Round 2, #27. |

7 ratings changed. These records changed only their rule:

| Record | Why |
|---|---|
| blades-in-the-dark-srd abilities `319a5f60` | Heat is the crew's (`game`), not each member's. |
| blades-in-the-dark-srd core-procedures `03de03d9` | Only the teammate who follows through gets the benefit. Round 2, #25. |
| blades-in-the-dark-srd core-procedures `1f633902` | Removed the unread `resisted`. Round 2, #28. |
| blades-in-the-dark-srd downtime-and-crew `02f4a789` | The coin goes to the crew (`game`), not to each member. Round 2, #24. |
| dnd-srd-5.2.1 class-features `0897a452` | Removed the unread `noticed` flag. |
| dungeon-world-data moves `0b00fb0d` | Removed the unread `learned` flags. |
| dungeon-world-data moves `0fc276a5` | Removed an ask whose options were made up and whose answer nothing read. |
| dungeon-world-data moves `13e17cca` | `side` includes you, so the second step gave you the bonus twice. |
| dungeon-world-data moves `23f70b9e` | Removed the unread `following` flag. |

## Spot-check round 1 (2026-12-02)

Every record whose rating moved when a person's review of 30 records was folded in. "Round 1" shows a change to the
rating against the first draft, made where the old rating was simply wrong.

| Record | Before | After | Round 1 | Why |
|---|---|---|---|---|
| blades-in-the-dark-srd abilities `00c6d7a8` | `manual` (roll-change, judgment) | `partial` (judgment) |  | Whether the score is a murder is a person to judge. |
| blades-in-the-dark-srd abilities `08f7cb05` | `partial` (roll-change, interrupt) | `partial` (interrupt, rule-change) |  | Reducing harm as it lands, and acting despite severe harm, are not written. |
| blades-in-the-dark-srd abilities `1573121a` | `manual` (roll-change, judgment) | `partial` (judgment) |  | How frightening violence is, is a person to judge. |
| blades-in-the-dark-srd abilities `20b473f8` | `partial` (interrupt, roll-change) | `partial` (interrupt) |  | Reducing harm as it lands is not written. |
| blades-in-the-dark-srd abilities `23ad5f83` | `manual` (roll-change, judgment) | `partial` (judgment) |  | Whether information anticipates a threat is a person to judge. |
| blades-in-the-dark-srd abilities `319a5f60` | `partial` (roll-change, judgment) | `partial` (judgment) |  | Passing yourselves off as ordinary citizens is a person to judge. |
| blades-in-the-dark-srd abilities `39592bfc` | `manual` (roll-change, judgment) | `partial` (judgment) |  | Being affected by fear is no condition in this game, so a person judges it. |
| blades-in-the-dark-srd abilities `4ff00442` | `full` | `partial` (rule-change) | full → partial | The fixed rep cost for the next Tier changes another rule, and is not written. |
| blades-in-the-dark-srd abilities `6754a82b` | `manual` (roll-change, judgment) | `partial` (judgment) |  | Whether a plan is a clandestine infiltration is a person to judge. |
| blades-in-the-dark-srd core-procedures `03de03d9` | `partial` (roll-change, judgment) | `partial` (judgment) |  | Whether the setup worked, and who follows through on it, are a person to judge. |
| blades-in-the-dark-srd core-procedures `0dea84a3` | `partial` (roll-change, judgment) | `partial` (judgment) |  | The Devil's Bargain itself is the GM's to set. |
| blades-in-the-dark-srd downtime-and-crew `04134d10` | `partial` (roll-change, judgment) | `partial` (narrative-outcome) |  | The GM turns the result into an entanglement. |
| blades-in-the-dark-srd downtime-and-crew `064e69ef` | `manual` (judgment, roll-change) | `partial` (judgment) |  | Weak points and defenses are the GM's call. |
| dnd-srd-5.2.1 class-features `0912c93b` | `partial` (spatial, interrupt, roll-change, duration, grant) | `partial` (spatial, interrupt, roll-change) |  | Range and sight, rolling after a failed roll, and a die whose size grows with level are not written. |
| dnd-srd-5.2.1 class-features `0a447571` | `partial` (interrupt, roll-change) | `partial` (interrupt) |  | Adding the die after seeing the roll is not written. |
| dnd-srd-5.2.1 feats `6055e49f` | `partial` (interrupt, roll-change, spatial) | `partial` (interrupt, spatial) |  | Changing a roll after it succeeds or fails, and the range, are not written. |
| dnd-srd-5.2.1 glossary `35f2a68f` | `partial` (interrupt, parameter) | `partial` (interrupt) |  | Halving the harm by landing well in liquid is not written. |
| dnd-srd-5.2.1 magic-items `02804d53` | `manual` (roll-change, parameter, modifier, spatial, duration, narrative-outcome) | `partial` (parameter, modifier, spatial, narrative-outcome) |  | The extra die has no damage type, resistance halves, and the light and the flames it puts out are spatial or story. |
| dnd-srd-5.2.1 spells `0016e24a` | `partial` (spatial, parameter) | `partial` (spatial) |  | Range and who stands within 5 feet of the target are not written. |
| dnd-srd-5.2.1 spells `00709338` | `partial` (spatial, duration, roll-change, parameter, narrative-outcome) | `partial` (spatial, narrative-outcome) |  | Touch, room in the stone, leaving it and where you land are spatial. Being unseen is story. |
| dnd-srd-5.2.1 spells `00f09c74` | `partial` (modifier, duration, spatial) | `partial` (spatial) |  | Touching a willing creature is not written. |
| dnd-srd-5.2.1 spells `011c4b62` | `partial` (spatial, parameter, roll-change, narrative-outcome) | `partial` (spatial, narrative-outcome) |  | Range and sight are not written; a plant that withers is story. |
| dnd-srd-5.2.1 spells `016bb83c` | `partial` (spatial, parameter, roll-change, interrupt, duration) | `partial` (spatial, interrupt) |  | Touch is not written, nor saving to keep the poisoning from ending. |
| dnd-srd-5.2.1 spells `01b686b0` | `partial` (roll-change, duration, spatial) | `partial` (spatial, roll-change) |  | Touch is not written. A modifier changes only its holder's rolls, so others' Disadvantage against it is not. |
| dnd-srd-5.2.1 spells `01cfc543` | `partial` (spatial, repeat, duration, parameter) | `partial` (spatial, repeat, duration, cost) |  | The Cylinder, a light for each creature in it, concentration and once a turn for each creature are not written. |
| dnd-srd-5.2.1 spells `04bf3414` | `partial` (spatial, choice, roll-change, duration) | `partial` (spatial, choice, duration) |  | Choosing up to three creatures in sight and range, and concentration, are not written. |
| dnd-srd-5.2.1 spells `05f94e5b` | `partial` (spatial, choice, roll-change, duration) | `partial` (spatial, choice, duration) |  | The Sphere, which creatures, waking by a shake, and concentration are not written. |
| dnd-srd-5.2.1 spells `07f30083` | `partial` (spatial, parameter) | `partial` (spatial) |  | Range is not written. |
| dnd-srd-5.2.1 spells `08b7d9a4` | `partial` (spatial, parameter, duration) | `partial` (spatial, duration) |  | Reach and concentration are not written. Strike is the attack, made on casting and on later turns. |
| dungeon-world-data monsters `0ace4329` | `partial` (judgment, grant, parameter) | `partial` (judgment, grant) |  | Tags and attack tags are stored as columns; what they do, and the GM's moves, are not written. |
| dungeon-world-data monsters `0ddc3bb6` | `partial` (judgment, grant, parameter) | `partial` (judgment, grant) |  | Tags and attack tags are stored as columns; what they do, and the GM's moves, are not written. |
| dungeon-world-data monsters `0f4678d5` | `manual` (judgment, grant) | `partial` (judgment, grant) | manual → partial | Tags and attack tags are stored as columns; what they do, and the GM's moves, are not written. |
| dungeon-world-data moves `06df0f24` | `manual` (narrative-outcome, roll-change) | `partial` (narrative-outcome, judgment) |  | The GM's answer is story, and which roll acts on it is a person's call. |
| dungeon-world-data moves `131a736d` | `manual` (roll-change, spatial) | `partial` (spatial) |  | In your presence is not written. |
| dungeon-world-data moves `1d4755b2` | `manual` (rule-change, roll-change) | `full` |  | Ignoring the first -1 is written as +1 while ongoing spells give a penalty. |
| dungeon-world-data moves `215f2420` | `manual` (narrative-outcome, roll-change) | `partial` (narrative-outcome, judgment) |  | The GM's answer is story, and which roll acts on it is a person's call. |
| dungeon-world-data moves `29f220eb` | `manual` (roll-change, modifier, judgment) | `partial` (judgment) |  | Defeat, giving up and redemption are a person to judge. |
| dungeon-world-data moves `306de0c7` | `partial` (interrupt, roll-change) | `partial` (roll-change, interrupt) | partial → manual | The limit is written; rerolling a roll already made is not. |
| emberreach callings `0c07e387` | `partial` (roll-change, rule-change, duration) | `partial` (roll-change, rule-change) |  | Riposte and Blooded need a die whose size is a Property; Executioner needs naturals; Dancer changes another rule. |
| emberreach callings `0c3205ed` | `partial` (modifier, interrupt, rule-change, spatial, grant) | `partial` (interrupt, rule-change, spatial, grant, cost) |  | Six talents. Shove and Iron Oath are written; costs and limits, Taunt and Sentinel, reach and immunity are not. |
| emberreach callings `2a57007b` | `manual` (roll-change, spatial) | `partial` (spatial, cost) |  | An ally next to the foe, and once a round, are not written. |
| emberreach callings `58a9df95` | `partial` (interrupt, roll-change, rule-change, spatial, judgment) | `partial` (rule-change, spatial, judgment) |  | Inspire, Cutpurse, Mockery's Bane and the song are written; the zone, being made a target, Vanish and A Friend Everywhere are not. |
| emberreach callings `60046294` | `manual` (interrupt, spatial, roll-change) | `partial` (interrupt, spatial) |  | Taking the hit in place of the ally, and reach, are not written. |
| emberreach callings `6280df80` | `manual` (roll-change, interrupt, modifier, rule-change, spatial, entity) | `partial` (roll-change, rule-change, spatial, entity, repeat) |  | Ember Shield and Overchannel's Bane are written; the extra spell die, Twinned, Quiet Casting, Ward-sense and Familiar are not. |
| emberreach callings `6a010857` | `manual` (roll-change, spatial) | `partial` (spatial) |  | Always knowing where it is, is not written. |
| emberreach callings `895de823` | `partial` (interrupt, choice, spatial, grant, roll-change) | `partial` (interrupt, choice, spatial, grant) |  | Six talents. The limits, Last Spark and Tempered Gut's Boon are written. |
| emberreach callings `8d416e1e` | `partial` (spatial, roll-change, rule-change, interrupt) | `partial` (spatial, parameter, interrupt, roll-change) |  | Shared Burden and Searing Faith's die are written; the zone, the fire type, Last Rites and Beacon's Bane on others are not. |
| emberreach combat `1b3d4ea5` | `partial` (roll-change, judgment) | `partial` (judgment) |  | The GM must narrate why. |
| emberreach core `4deb106e` | `partial` (judgment, narrative-outcome, roll-change) | `partial` (judgment, narrative-outcome) |  | Whether the help fits is the GM's call; sharing consequences is story. |
| emberreach magic `3b09884d` | `full` | `partial` (judgment) | full → partial | The rules do not say who picks the Wound that goes. A miss by 1 to 3 still works, as success at a cost (core 2.1). |

50 ratings changed. 40 more records changed only their rule.
