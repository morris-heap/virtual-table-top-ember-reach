# Rating changes after the spot-checks

Newest first. The reasons are in [the results](../../../docs/object-model/rule-format-results.md#after-the-spot-check).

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
