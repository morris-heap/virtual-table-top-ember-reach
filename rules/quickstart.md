# Emberreach — Quickstart (v0.51)

> For someone who has never played. It teaches what a first session needs and leaves the rest to the core rules, which win
> where the two differ. `app/src/engine/quickstart.test.ts` holds its numbers to the GameSet.

---

## 1. Welcome to the Reach

The islands are adrift. Rivers run through the sky, hail falls in chunks the size of ships, and most of the world isn't on
any map. Behind it all is the **Emberreach**, or just the Reach: a hidden dimension of pure chaos.

A rare few people are born with an **Ember**, a soul that burns brighter than other people's, and with it a **Spark**, one
strange power that nobody else has. You are one of them. When Embers gather, they make a **Flame**. That's your party.

One of you is the **Game Master** (GM), who describes the world and plays everyone in it. The rest of you each play one
**hero**. You say what your hero does, and when it could go wrong, you roll.

### 1.1 What to do first

| Do this | Takes | Where |
|---|---|---|
| Read how a roll works | 2 minutes | §2 |
| Make a hero | 15 minutes | §3 |
| Play a short scene that teaches fighting and chips as you go | One scene | §6 |

Leave §4 and §5 until the scene sends you there.

### 1.2 On the table

- A **d20** for each player, and some **d4, d6, d8, d10 and d12** to share
- The **Ember deck**: ordinary playing cards, **with both Jokers**
- The **chip bag**: 25 white, 15 red and 8 blue poker chips, in a bag you can't see into
- A [character sheet](../sheets/character-sheet.md) and a pencil for each player

### 1.3 When you want more

This guide is the short version. Look things up in the core rules when they matter, not before.

| When you want | Read |
|---|---|
| Every talent of your Calling | Core rules §4 |
| The other spells | Core rules §5.3 |
| Weapons and armor | Core rules §7 |
| Every condition | Core rules §6.9 |
| To level up | Core rules §9 |
| What your Spark becomes | Core rules §10 |

---

## 2. The one roll

When you try something that could fail, and failing would matter, roll a **Test**:

> **d20 + Attribute + Skill rank**, to meet or beat a **Difficulty (DC)**

The GM says which Attribute and Skill fit, or you suggest a pair. Climbing a wall is Might + Athletics. Lying to a guard is
Presence + Deceive. No rank in the Skill? Roll anyway, with just your Attribute.

| Difficulty | DC |
|---|---|
| Easy | 8 |
| Standard | 12 |
| Hard | 16 |
| Heroic | 20 |
| Legendary | 24 |

### 2.1 How well did it go?

| Your total | Result |
|---|---|
| Beats the DC by **5 or more** | **Strong success:** it works, and you **draw a chip** (§5) |
| Meets or beats the DC | **Success:** it works |
| Misses by **1–3** | **Success at a cost:** it works, but the GM adds a Complication or draws a chip |
| Misses by **4 or more** | **Failure:** it doesn't work, and the situation changes |
| Natural **20** (the die shows 20) | **Triumph:** a Strong success and something extra, which you describe |
| Natural **1** (the die shows 1) | **Fumble:** a failure and a Complication |

*Example:* Bram leaps for a passing boat, DC 12. His Might is +4 and his Athletics is 2, so he rolls d20 + 6. He rolls
a 4, for 10. That misses by 2: he makes it aboard, and his lantern doesn't.

### 2.2 Plunder and Peril

- When things favour you, you get a **Plunder**: roll **1d4** and add it. A second Plunder makes it 1d6, and a third 1d8,
  the most you can have.
- When things are against you, you take a **Peril**: roll **1d4** and subtract it. More Perils grow the same way.
- They cancel one for one, so you only ever roll what is left.
- **Help a friend:** say *how* you help, and they get a Plunder. If they fail, you share what happens.
- **All together:** when everyone must do it, such as sneaking past a camp, everyone rolls. If at least half of you
  succeed, you all do.

---

## 3. Make a hero

Nine steps, about 15 minutes. Write on your sheet as you go. Can't decide? Take the first thing that makes you grin. In
more of a hurry? The app has ready-made characters to copy.

1. **Ancestry:** pick one (§3.1). Write its trait.
2. **Calling:** pick one (§3.2). It is what you're good at. Copy its card, with its signature and both talents.
3. **Attributes:** copy the six on your Calling's card, then add your Ancestry's bonus.
4. **Background:** pick one (§3.3). Add 1 rank to each of its two Skills, and write who you know.
5. **Two more ranks:** add 1 to any two Skills, or 2 to one. No Skill goes above 3. **Notice** is always useful.
6. **Gear:** your Calling's kit is on its card. You also have a backpack, bedroll, rope, torches, 20 silver, and a
   **Supply die** of d8 for food and water.
7. **Numbers:** work out Grit, Ember and Dodge from your card. **Will** is your Spirit. You have 3 **Wound** slots and a
   Speed of 2.
8. **Oath:** one thing your hero has sworn to do (§3.4).
9. **Spark:** pick one, or roll for it (§3.5).

Then name your hero and tell the table who they are in one sentence.

**The six Attributes**

| Attribute | It covers |
|---|---|
| **Might** | Strength, endurance, heavy weapons |
| **Grace** | Agility, stealth, bows and light weapons, dodging |
| **Wits** | Noticing, reacting, how many cards you draw in a fight |
| **Lore** | Learning, memory, arcane magic |
| **Spirit** | Willpower, faith, divine magic, facing fear |
| **Presence** | Charm, threats, leading, lying |

*Want to set your own?* All six start at 0. Spend 6 points at 1 each. Only one Attribute can reach +3, and one may drop to
−1 for a 7th point. Then add your Ancestry's bonus.

### 3.1 Ancestries

| Ancestry | Bonus | Trait |
|---|---|---|
| **Human** | +1 to any | **Adaptable:** 1 extra Skill rank and 1 extra talent, from your Calling's list in core rules §4 |
| **Stoneborn**, squat, grey-skinned miners of the old Reach-scars | +1 Might | **Bedrock:** once a scene, ignore being knocked Prone, pushed or Grabbed. You see in darkness as if in dim light, and have a **4th Wound slot** |
| **Wildkin**, beast-featured folk: fox, bear, owl or hare | +1 Grace or Wits | **Instinct:** you can't be surprised. Pick one: keen nose, claws (d6 unarmed), night eyes, or +2 to jumping |
| **Emberkin**, humans with glowing veins and warm skin | +1 Spirit | **Inner Flame:** halve fire and cold damage. Once per rest, shed light 10 m around you or light something you touch |
| **Hollowborn**, automatons the Reach woke with souls | +1 Lore or Might | **Unliving:** you don't eat, sleep or breathe, and poison and disease can't touch you. Healing magic heals you for half. A Craft Test during a rest repairs you fully |

### 3.2 Callings

| If you want to… | Play |
|---|---|
| Stand in front and protect people | **Anchor** |
| Strike fast, up close | **Reachblade** |
| Throw magic | **Rifter** |
| Heal, and burn what has no soul | **Flamekeeper** |
| Hunt, track and shoot | **Driftchaser** |
| Talk, trick and stab | **Silvertongue** |
| Swallow strange stones for power | **Kilnheart** |
| Grab, throw and punch | **Riptide** |
| Make one perfect shot | **Longshot** |

On the cards, *(Action)*, *(Fast)* and *(Reaction)* say what a talent costs on your turn (§4.2), and *1 Ember* what it
burns. The two talents are a good first pair. The other choices are in core rules §4.

#### Anchor

- **Attributes:** Might +3, Grace +1, Wits +1, Lore −1, Spirit +2, Presence 0
- **Skills:** Melee 2, Athletics 1
- **Grit** 17 + Might · **Ember** 2 + Spirit · **Dodge** 4 + Grace
- **Attack:** sword, d20 + Might + Melee, for d8 + Might
- **Kit:** sword, shield, plate armor (a Peril on Stealth, climbing and swimming)
- **Bulwark** (Reaction): when an ally within reach is attacked, you take the hit instead. Roll your own dodge with a
  Plunder.
- **Taunt** (Action, 1 Ember): every foe within Near must target you on its next turn, or take a Peril on every attack.
- **Shield Wall:** allies adjacent to you get +1 Dodge.

#### Reachblade

- **Attributes:** Might +1, Grace +3, Wits +2, Lore −1, Spirit 0, Presence +1
- **Skills:** Melee 2, Athletics 1
- **Grit** 14 + Might · **Ember** 2 + Grace · **Dodge** 1 + Grace
- **Attack:** two short swords, d20 + Grace + Melee, for d6 + Grace
- **Kit:** two short swords, leather armor
- **Flurry:** when you hit with a Strong success, make one extra attack right away.
- **Twin Fang:** with two light weapons, roll both damage dice and keep the higher.
- **Riposte:** when you dodge an attack with a Strong success, deal your weapon die in damage.

#### Rifter

- **Attributes:** Might −1, Grace +1, Wits +2, Lore +3, Spirit +1, Presence 0
- **Skills:** Spellcraft 2, Arcana 1
- **Grit** 11 + Might · **Ember** 4 + Lore · **Dodge** 0 + Grace
- **Attack:** *Ember Bolt*, d20 + Lore + Spellcraft, for 1d10 fire, out to Far
- **Kit:** a wand or orb, a dagger, a spellbook, ink
- **Arcane Casting:** you know three spells (each an Action). **Ember Bolt** (0 Ember) is your attack. **Shatter**
  (1 Ember) deals 2d6 thunder damage to everyone in one zone: roll against each foe's Defense. **Binding Glyph**
  (1 Ember) rolls against one foe's Resolve, and it can't move until it passes a DC 12 Might Test at the end of its turn.
- **Ember Shield** (Reaction, 1 Ember): +3 Dodge against one attack.
- **Familiar:** a small Reach-spirit scouts, carries, and can deliver touch spells.

#### Flamekeeper

- **Attributes:** Might +2, Grace 0, Wits +1, Lore −1, Spirit +3, Presence +1
- **Skills:** Spellcraft 2, Medicine 1
- **Grit** 13 + Might · **Ember** 4 + Spirit · **Dodge** 3 + Grace
- **Attack:** *Radiant Lash*, d20 + Spirit + Spellcraft, for 1d8 radiant; or a mace, d20 + Might + Melee, for d8 + Might
- **Kit:** mace, shield, chain armor (a Peril on Stealth), a holy symbol, bandages (3 uses, +1d6 Grit each)
- **Divine Casting:** you know three spells (each an Action). **Mend Wounds** (1 Ember) needs no roll: an ally in reach
  recovers 2d6 + Spirit Grit. **Radiant Lash** (0 Ember) is your attack. **Bless** (1 Ember) needs no roll: every ally in
  your zone gets a Plunder on their next Test.
- **Searing Faith:** your melee hits deal +1d4 fire damage.
- **Last Rites** (Reaction, 2 Ember): an ally about to be taken Down stays at 1 Grit instead.

#### Driftchaser

- **Attributes:** Might +1, Grace +3, Wits +2, Lore −1, Spirit +1, Presence 0
- **Skills:** Ranged 2, Survival 1
- **Grit** 13 + Might · **Ember** 2 + Wits · **Dodge** 1 + Grace
- **Attack:** bow, d20 + Grace + Ranged, for d8 + Grace, out to Far
- **Kit:** bow and 20 arrows, a knife, leather armor, a snare kit, a **Wayflame** lantern that leans toward the nearest
  island's heart
- **Quarry:** mark one foe per scene. You get a Plunder on every Test against it, and always know where it is.
- **Volley** (Action, 1 Ember): attack every foe in one zone with a single roll.
- **Pinning Shot:** when you hit, the target's Speed drops to 0 until the end of its next turn.

#### Silvertongue

- **Attributes:** Might −1, Grace +2, Wits +1, Lore +1, Spirit 0, Presence +3
- **Skills:** Persuade 2, Deceive 1, Stealth 1
- **Grit** 11 + Might · **Ember** 3 + Presence · **Dodge** 1 + Grace
- **Attack:** a light blade, d20 + Grace + Melee, for d6 + Grace. Put one of your ranks from step 5 in Melee
- **Kit:** a light blade, leather armor, a disguise kit, lockpicks, a vial of poison (+1d6 on one hit)
- **Opening:** once a round, when you hit a foe that an ally is next to, or one that hasn't acted yet this round, add
  +2d6 damage.
- **Inspire** (Reaction, 1 Ember): give an ally a Plunder on any Test.
- **Silver Song** (Fast, 2 Ember): all allies in your zone recover 1d6 Grit.

#### Kilnheart

- **Attributes:** Might +3, Grace +1, Wits 0, Lore +2, Spirit +1, Presence −1
- **Skills:** Melee 2, Craft 1
- **Grit** 13 + Might · **Ember** 2 + Might · **Dodge** 1 + Grace
- **Attack:** an axe in both hands, d20 + Might + Melee, for d10 + Might
- **Kit:** axe, leather armor, a mineral pouch, a mortar and pestle
- **Crucible:** once on your turn, without using your Action, pay 1 Ember and swallow a mineral you know. It lasts until
  the scene ends. You know three. **Sulfur:** your weapon hits deal +1d4 fire damage. **Rootstone:** you can't be knocked
  Prone, pushed or Grabbed. **Marrowsalt:** recover 1d8 + Might Grit at once.
- **Twin Draught:** hold two minerals at once, instead of one.
- **Flashpoint:** end a held mineral to add +2d6 damage to a hit.

#### Riptide

- **Attributes:** Might +3, Grace +2, Wits +1, Lore −1, Spirit +1, Presence 0
- **Skills:** Melee 2, Athletics 1
- **Grit** 16 + Might · **Ember** 2 + Might · **Dodge** 1 + Grace
- **Attack:** your fists, d20 + Might + Melee, for d8 + Might
- **Kit:** weighted hand wraps, leather armor, a flask of grog
- **Undertow:** once a round, when you hit a foe, you may also Grab it, pull it into your zone, or throw it one zone. A
  Grabbed foe can't move until it passes an Athletics or Grace Test against 10 + your Might + Athletics.
- **Haymaker** (Action, 1 Ember): make an unarmed attack. On a hit, the target falls Prone. On a Strong success, it is also
  Stunned until the end of its next turn.
- **Second Wind** (Fast, 1 Ember): once a scene, recover 1d6 + Might Grit.

#### Longshot

- **Attributes:** Might 0, Grace +3, Wits +2, Lore 0, Spirit +1, Presence 0
- **Skills:** Ranged 2, Notice 1
- **Grit** 11 + Might · **Ember** 2 + Wits · **Dodge** 1 + Grace
- **Attack:** longbow, d20 + Grace + Ranged, for d8 + Grace, out to Far
- **Kit:** longbow and 20 arrows, a knife, leather armor, a spyglass
- **Steady Aim:** if you haven't moved this turn, your ranged attacks get a Plunder, and can reach **Extreme** range.
- **Deadeye** (Fast, 2 Ember): your next ranged attack this turn deals +1 weapon die of damage, and is a critical on a 19
  or 20.
- **Called Shot:** on a hit, deal half damage and instead disarm the target, knock it Prone, or Blind it until the end of
  its next turn.

### 3.3 Backgrounds

What you did before your Ember made you a target.

| Background | +1 rank in each | You know |
|---|---|---|
| **Drift-farmer** | Nature, Athletics | Your home island's elder, if you can find the island again |
| **Scar-miner** | Craft, Notice | A fence who buys strange stones, no questions asked |
| **Flamekeeper foundling** | Medicine, Insight | A Flamekeeper priest |
| **Anchorhold noble** | Persuade, History | An estranged sibling at court |
| **Convoy marine** | Survival, Intimidate | A merchant who trusts you |
| **Harbor busker** | Perform, Sleight | A gossip who hears every sailor's tale |
| **Reach scholar** | Arcana, History | A rival with a competing theory of the Reach |
| **Node-war deserter** | Stealth, Melee | An old squad-mate, still fighting |
| **Hollow-dweller** | Athletics, Notice | A crystal-cutter who still lives below |
| **Leviathan whaler** | Ranged, Survival | A captain chasing the beast that sank her ship |
| **Drift corsair** | Athletics, Intimidate | Your old captain, who marooned you |
| **Tether smuggler** | Deceive, Stealth | A forger who owes you, or wants you dead |

### 3.4 Your Oath

Finish the sentence: **I will…** Pick something you could act on tonight. *I will find who burned my village. I will never
again leave a crewmate behind. I will find whoever built me, and learn why.*

- Once a session, when your Oath drives a choice, **draw a chip**.
- Once a session, when it is directly on the line, call an **Oath Surge:** ignore the Perils from your Wounds until the end
  of the round.
- The Reach doesn't care what you swear, only that you mean it. Knowingly break your Oath and you carry a lasting Peril on
  Spirit Tests, which rest doesn't heal (core rules §8.3).

### 3.5 Your Spark

Pick the one that makes you laugh, or roll a **d10**, and roll again on a 10. No two heroes share a Spark. Sparks that use an
Attribute you're good at are the easiest to start with. Write down both its Tricks and its counter.

- A **Trick** costs your Fast action and no Ember, unless it says Action or Reaction. Use it as often as you like.
- A **Spark Test** is d20 + the Spark's Attribute + 1.
- While its **counter** is around, your Tricks don't work.

| d10 | Spark | Attribute | Your Tricks | Counter |
|---|---|---|---|---|
| 1 | **Shrimpfist** | Might | **Carapace:** armored claws. Unarmed strikes deal d8, and you have +1 Dodge while they're out. **Snap:** a crack that shatters a lock and is heard three zones off | Cold |
| 2 | **Gnaw** | Might | **Chew:** bite through wood in seconds. Once a scene, a good armful heals you 1d6 Grit. **Grip:** hang from anything by your teeth, both hands free | Ironwood and chew-proofed things |
| 3 | **Rebirth** | Spirit | **Emberblood:** once a scene, you or an ally in Reach recovers 1d6 + Spirit Grit. **Warmth:** a steady flame in your palm lights a zone and keeps the cold off | Water, or no air to burn |
| 4 | **Soup** | Lore | **Ladle:** turn what two hands could hold into soup: a lock, a dagger, a plank. **Taste:** sip it, and learn one true thing about what it was | Salt |
| 5 | **Foulwind** | Presence | **Reek:** everyone in Reach who can smell takes a Peril on their next Test. **Waft:** send it to one creature within Near instead, or hide it | Strong wind or rain |
| 6 | **Null** | Lore | **Pocket:** hide up to an armful of small things in a void nobody can find. **Safekeeping** (Reaction): what would be taken from your hand drops into the void, and comes back on your next turn | Bright, holy light |
| 7 | **Threadweave** | Grace | **Tug:** yank a loose thing from Near to your hand. **Tripline** (Action): Spark Test vs a foe's Defense, in Near, to knock it Prone. **Lifeline** (Reaction): catch an ally within Near who falls or is pushed | Fire and oil |
| 8 | **Idle** | Wits | **Honey:** slow one object you touch for a few seconds. **Lull** (Reaction): a creature within Reach moves 1 zone less this turn | Loud noise or sudden shock |
| 9 | **Overdrive** | Grace | **Redline:** once a scene, +1 Speed and no Perils from Wounds until the end of your next turn. **Read the Room:** know which foe moves next, and roughly how hurt each one is | Sedatives, sleep, calming poisons |

Your Spark grows into something enormous later. For now, if you can describe it, ask the GM if it works.

---

## 4. Fighting

### 4.1 Cards decide who goes when

At the start of every round, draw **1 card** from the Ember deck. Then make a **Wits Test, DC 12**: just d20 + Wits.

| Your Wits Test | Your hand |
|---|---|
| Strong success | 3 cards |
| Success | 2 cards |
| Success at a cost, or worse | 1 card |

- **One card is one turn.** Everyone, heroes and foes, acts in one order, **highest card first**. Aces are high, and Jokers
  are highest of all. On a tie: Spades, Hearts, Diamonds, Clubs.
- **Show your cards.** You can **pass one** to a teammate for free, any time before it's played.
- **A Joker** gives a Plunder on that turn's first Test.
- **At the end of the round,** discard what you didn't play, but you may keep **one** card up your **sleeve**. Play it in a
  later round to **interrupt** a turn being taken on a lower card.
- **Foes draw too.** The GM draws one face-up hand for each group of the same foe. Each foe acts once a round, and each card after
  the group's first gives it one more attack.

### 4.2 Your turn

On each card you play, you get all three:

| You get | To spend on |
|---|---|
| **1 Action** | **Attack**, or **cast** a spell · **Dash:** move again · **Disengage:** leave a foe safely · **Help** a friend · **Hide:** a Stealth Test vs 10 + the foes' best Wits · **Study** a big foe: a Test for a clue to its counter, and 3 clues tell you what it is. A Boss takes half damage until one of you uses it · **Ready** something for later · anything else you can describe |
| **1 Fast action** | A Spark Trick, a talent marked *Fast*, or an item |
| **1 Move** | Up to 2 zones |

You can trade your Action for a second Fast action. You also get **1 Reaction** each *round*, on anyone's turn, for things
marked *Reaction*.

### 4.3 Where everyone is

The GM sketches the place as **zones**: a deck, a stair, a ledge.

| Distance | Means | Who can hit you there |
|---|---|---|
| **Reach** | Right next to you | Anyone |
| **Near** | 1 zone away | Thrown blades |
| **Far** | 2–3 zones away | Bows and most spells |
| **Extreme** | 4–6 zones away | Only a Longshot who stands still |

If you leave a zone with a foe in it, that foe gets a free attack on you, unless you **Disengage**. Zones that are hard
going, such as rubble or mud, cost 2 zones of your Move to enter. Playing on a map with hexes? See core rules §6.3.

Opening or shutting a door is free on your turn. Picking a lock is an Action and a Test.

### 4.4 You attack

> **d20 + your attack bonus** vs the foe's **Defense**

| Your roll | What happens |
|---|---|
| **Hit** | Roll your damage |
| **Strong success** | Add one more weapon die of damage, and draw a chip |
| **Natural 20** | A **critical:** add that die, then **double** it all |
| **Miss by 1–3** | A **Glancing hit:** half damage, rounded down, and nothing that happens "on a hit" |

**Spells** roll the same way, but a Strong success adds no die, and a natural 20 only doubles the damage. If you miss by 1–3,
the spell works, and you lose 1 Grit for each Ember you spent.

### 4.5 A foe attacks you

**You** roll, not the GM:

> **d20 + Dodge** vs the foe's **Attack DC**

| Your roll | What happens |
|---|---|
| **Success** | It misses you |
| **Miss by 1–3** | Half damage |
| **Miss by 4 or more** | Full damage |
| **Natural 1** | A critical: double damage |

You roll its damage, too. Against fear and other attacks on your mind, roll **d20 + Will** vs its **Will DC** instead.

*This is the Storyteller style, where the GM never rolls. A GM who likes dice can choose the other style, with the same odds:
core rules §6.5.*

### 4.6 Getting hurt

- Damage comes off your **Grit**. That is stamina and luck, not blood.
- If it would go below 0, stop at 0 and take **1 Wound**. At 0 Grit, **every hit that deals damage is a Wound**.
- **Each Wound:** roll a **d6** for an Attribute (1 Might, 2 Grace, 3 Wits, 4 Lore, 5 Spirit, 6 Presence). Every Test with it
  takes a Peril.
- **All your Wound slots full?** You're **Down**. Once a round, at the start of your turn, roll **d20 + Spirit**. A 10 or more
  holds on, a natural 20 gets you up with 1 Grit, and three failures mean your hero dies.
- **Any healing gets you up.** A friend can also spend their Action on a DC 12 **Wits + Medicine** Test to stop your death
  rolls. Your Wounds stay, though, so the next one puts you Down again.
- **The Last Stand:** while Down, you can give up your Oath for one final turn with three Actions, plus your Fast action and
  Move. Then your hero dies a hero's death.
- **Afterwards:** an hour's rest brings back half your Grit and Ember. A night's rest brings back all of both, and heals 1
  Wound.

### 4.7 Conditions you'll meet first

| Condition | What it does |
|---|---|
| **Prone** | Melee attacks against you get a Plunder, and ranged ones a Peril. Standing up costs a Move |
| **Grabbed** | You can't move until you pass an Athletics or Grace Test |
| **Blinded** | A Peril on your attacks and dodges |
| **Stunned** | No Actions, Fast actions or Reactions, and a Peril on your dodges |
| **Hidden** | Your first attack gets a Plunder, and foes have to find you first |

---

## 5. Chips

Each of you holds your own chips, white, red and blue. All your crew's chips together are your **Heat**.

- **You always draw without looking.** What you roll never picks the colour.
- **At the start of every session, draw 2 chips** from the bag.
- **Draw 1 more** for a Strong success or a Triumph, and when your Oath drives a choice.
- **You can hold 6 chips** at level 1, of any colour. They're yours until you use them, so save up for something big.

There are two ways to use one: **spend** it for something certain, or **gamble** it for something bigger. The crew can put
only **one chip on each roll**.

### 5.1 Spend them

One chip buys one line, and the chip goes back in the bag. It takes no Action. A better colour can pay for a lesser one (blue,
then red, then white), with no change.

| Chip | What you get |
|---|---|
| White | Heal **1** of your Wounds |
| White | Add a Plunder to a Test, before you roll |
| White | Add one more weapon die of damage to a hit |
| White | Learn how much Grit a foe has left |
| White | Steady a Wayflame lantern in a storm |
| Red | Heal **2** of your Wounds |
| Red | Take an extra Move, on your turn |
| Red | Turn a Success at a cost into a Success, or a Glancing hit into a clean one |
| Red | Recover 1d8 + your level in Grit |
| Blue | **Change what just happened:** your miss becomes a hit, or a foe's hit on you or a friend becomes a miss |
| Blue | **Get someone back up:** a friend who is Down stands with half their Grit, and 1 Wound healed |
| Blue | **Act again:** take an extra Action, on your turn and once a turn |
| Blue | **Refill your Ember** |

### 5.2 Gamble them

Put a white or red chip on a roll before it's made, yours or a friend's. A blue can only be spent.

| Chip | On an attack | On any other Test |
|---|---|---|
| **White** | A hit adds a weapon die, and its damage dice **explode:** when one rolls its highest face, roll it again and add it | Two Plunders |
| **Red** | A hit is a critical, and a critical deals triple | A Success becomes a Strong success, and a Strong success a Triumph |

- **Win,** even at a cost, and you get the effect. The chip goes back in the bag. On a **natural 20, you keep it**.
- **Lose,** and the GM gets it.
- **All in:** put in every chip you hold, at least 3, on one attack. Hit, and each chip adds a weapon die that explodes. Miss,
  and the GM gets the lot.

### 5.3 The GM has chips too

The GM's chips are called **Dread**, and they sit where everyone can see them. The GM draws 2 for each hero when an
adventure starts, and gains more from your Fumbles, from costs, and from every gamble you lose. Each one buys something nasty:
a Peril on your Test, a foe's worst trick, reinforcements.

The GM can also gamble a white or red chip on a foe's attack. **Dodge it, or cancel it with a blue, and that chip is yours.**

**Before you gamble, count.** More Heat than Dread, and your crew can afford the risk. More Dread, and losing one more chip
to the GM could hurt.

### 5.4 Combos

Two of you hold the **same high card**, a Jack, Queen, King or Ace? Play them together as one turn, and describe what you do
between you. One of you lands the attack, and each card's suit adds something:

| Suit | With a pair of Jacks |
|---|---|
| **Hearts** | One more weapon die of damage |
| **Spades** | Knock the foe Prone, push it 1 zone, or disarm it |
| **Clubs** | A Plunder on both your rolls |
| **Diamonds** | +2 Dodge for you both until your next turn |

Higher pairs do more: the whole table is in core rules §6.14. Passing cards is how you build a pair.

---

## 6. Your first scene

A practice scene with nothing to spoil, so read it out together. Every number is in the open this once. Any number of heroes
can play, with whoever is GM reading the parts in boxes.

**Before you start:** each player draws 2 chips. The GM draws 2 for each hero.

### 6.1 The Patient Goose

> Your boat noses out of the cloud, and there she is: the *Patient Goose*, a fat little trader, snagged by her anchor chain on
> a rock the size of a church. She's tilting. On her stern, a boy is waving a shirt. "They're in the hold!" he shouts. "They're
> *eating* it!"

There is a gap between the boats, and a great deal of sky under it.

**Learn the roll (§2).** Each of you says how your hero gets across, and picks the Attribute and Skill that fit: Might +
Athletics to jump, Grace + Athletics to run along the chain, something stranger with a Spark. It's **DC 12**.

- **Success at a cost:** you're across, but you've dropped something, or you're hanging from the rail.
- **Failure:** you fall short, and the chain catches you. Lose 1d4 Grit and climb up.
- Try helping each other, or spending a white chip for a Plunder *before* you roll.

### 6.2 What's in the hold

> The hatch bursts. Something hauls itself up into the light: a crab as big as a barrel, with a ship's biscuit in one claw and
> most of a chair in the other. It looks at the chair. It looks at you. It drops the chair.

There is **one crab for every two heroes**, rounded up. The ship has three zones in a row: the **bow**, where you are, the
**deck**, where the crabs are, and the **stern**, where the boy is.

| Ledge crab | |
|---|---|
| **Defense** | 12 |
| **Grit** | 9 |
| **Attack DC** | 12, for 2d4 damage |
| **Wits** | 0 |
| **Moves** | 1 zone |

**Round one: cards and turns (§4.1, §4.2).** Everyone draws a card and makes the Wits Test. The GM draws for the crabs, and a
player rolls their Wits Test. Then count down from the highest card. On your turn, move, attack, and try a Trick.

- When you hit, roll your damage and take it off the crab's 9 Grit. At 0, it's out.
- When a crab attacks, it goes for whoever is nearest. That player rolls to dodge (§4.5), and rolls the damage if it lands.

**Round two: chips (§5).** Before someone attacks, gamble a chip on it. Before a crab attacks, the GM gambles one too.

**Round three, if you need it: teamwork.** Pass a card to someone who can use it better. Does anyone hold a pair of high cards?

### 6.3 Afterwards

> The boy climbs down and counts his fingers. "That's all of me," he says. He looks past you, at the rock. "Only, that's not
> where we ran aground. It was *following* us."

The crabs are gone, and the scene is over. You keep the chips you have left. Take an hour's rest and get back half your Grit
and Ember.

Now you know how to play. What the rock wants is up to your GM. The app has
ready-made adventures to play next.
