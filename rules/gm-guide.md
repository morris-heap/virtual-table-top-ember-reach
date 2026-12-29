# Emberreach — GM Guide (v0.20)

## 1. The GM's job

- **Describe** the world, **play** the people and monsters in it, and **call for Tests**
  only when failure would matter.
- **Pick your style for each Game** (core rules §6.5). As a **Storyteller** you roll nothing: foes have fixed numbers,
  heroes roll against them, and a foe's hand Test is rolled by the app or any player. As a **Dice-rolling GM** you roll
  your foes' hands and attacks, d20 + (Attack DC − 10) vs a hero's Defense (12 + Dodge). The odds are the same.
  Either way, spend your attention on narration, on your foes' cards, and on your chips, your **Dread** (core rules §6.8).
- **Complications, not dead ends.** When a hero succeeds at a cost or fails, change the situation:
  an alarm, a broken tool, a new threat, a hard choice.

### 1.1 Complication ideas

Lose time · lose gear · make noise · split the party · reveal the wrong thing ·
make an enemy · hurt yourself (1d6) · the GM draws a Dread chip · a foe appears · the ground gives way

---

## 2. Foe stat blocks

Foes use a small, fixed block. Their numbers are DCs the heroes roll against. **Their damage is dice**, which the
targeted hero rolls in Storyteller style. It explodes only when you gamble a white chip on the attack (core rules §6.8).

| Line | What it says |
|---|---|
| **Name** | With its tier: Minion, Standard, Elite or Boss |
| **Defense** | Heroes roll to hit against this |
| **Grit** | Minions drop on any hit |
| **Attack DC** | Heroes dodge against this, and a Dice-rolling GM adds DC − 10 to the d20. The damage follows it, as XdY + Z |
| **Will DC** | Only if it has mental attacks. Heroes roll Will against this |
| **Resolve** | Spells that target Resolve roll against this. If it isn't listed, use Defense |
| **Moves** | How many zones |
| **Attributes** | Might, Grace, Wits, Lore, Spirit, Presence. Wits sets the hand (core rules §6.1) |
| **Traits** | Passive abilities |
| **Counter** | What turns the fight against it, the skill to study it with, and three clues (§2.3) |
| **Dread** | Abilities that cost you a chip: (white) or (red). A higher colour can pay, and two chips never add up |

**How far an attack reaches.** A foe's attack reaches Reach unless its block says otherwise: *(Near)* or *(Far)* after the
damage, or a ranged weapon such as a bow. On a hex map, measure it in hexes (core rules §6.3).

**A foe's Fast action.** On each turn a foe also has 1 Fast action, for something quick: open a door, drink a potion, or an ability
that says it costs one. It never attacks with it, so encounter budgets (§4) stay as they are (core rules §6.2).

**A foe that becomes an ally** (core rules §6.10) keeps its block. The player it is attached to rolls for it, with
each DC as a bonus of DC − 10, and it acts on one of that hero's cards each round. Its Dread abilities don't work while it's an ally.

### 2.1 Tiers

| Tier | Grit | Notes |
|---|---|---|
| **Minion** | 1 hit | Act in groups of 3–6 as a single **swarm** that draws 1 card and makes one attack per round |
| **Standard** | 8–20 | One attack per turn. All identical foes are one group with one hand; each foe takes one turn a round, and each card after the first gives the group one bonus attack (core rules §6.1) |
| **Elite** | 25–45 | Two attacks per turn, or one attack plus a Dread ability. A lone Elite is a group of one: one turn a round, plus a bonus attack for each extra card |
| **Boss** | 55 per hero at levels 1–2, 80 per hero from level 3 | One attack per turn, and Tough (§2.3). Draws its hand plus 1 card for every two heroes, rounded up, with no 3-card limit (core rules §6.1); a blue Dread chip adds a turn at the end of the round (core rules §6.8). New phase at half Grit, at once and without using a turn |

**Attributes.** A foe's highest Attribute depends on its tier: **Minion +1, Standard +2, Elite +3, Boss +4**. Its
lowest is −1. An NPC uses the Standard cap. A foe or NPC with none listed uses 0. **Wits matters most:** a group's hand
averages 1 + (13 + 2 × Wits) / 20 cards, so each step of Wits is about 0.1 bonus attacks a round. A swarm always draws
1 card, so its Wits never matters.

**Soulless and Reach Leaks** (core rules §6.12). A foe with no living soul (the dead, an automaton the Reach never
woke, a Reach Leak) is **Soulless**: say so in its block. The Flamekeepers' holy fire works best against it. A **Reach
Leak** brought to 0 Grit is dispersed for the scene, not killed. It re-forms when you decide, unless a Flamekeeper
seals it with *Seal the Breach*.

**Foe combos.** Foes combo (core rules §6.14) only with a trait that says so:

- **Packbound.** Beasts that hunt together. Two Packbound foes of the same pack holding a matching J/Q/K/A combo, like
  heroes. Drop the pack below two and the combo is gone.
- **Drilled.** Trained soldiers under an officer. Drilled foes combo while their officer stands. Down the officer and
  the combo breaks.
- **A Flame.** A villain's own crew of Ember-bearers combos freely, like heroes.

**Your cards.** Your foes' hands are face up, so let the players plan around them. You can sleeve a card for a foe group
(it turns face down), throw a Peril at a hero's Test when you draw a Joker, and once per scene use an **Ace** sleeved from a foe's own hand to turn a hero's success into
a Success at a cost *(provisional)*.

### 2.2 Numbers by level (guideline)

| Party level | Foe Defense | Attack DC | Standard damage |
|---|---|---|---|
| 1–2 | 11–12 | 12 | 4–6 |
| 3–4 | 13 | 13 | 6–8 |
| 5–6 | 14 | 14 | 8–11 |
| 7–8 | 15 | 15 | 11–14 |
| 9–10 | 16 | 16 | 14–18 |

**Damage as dice.** Foe damage is dice with the same average as the flat number. Flat bonuses (*Pack* +2, *Commander*
+1) stay flat.

| Average | Dice | Average | Dice |
|---|---|---|---|
| 3 | 1d4 + 1 | 9 | 2d6 + 2 |
| 4 | 1d4 + 2 | 10 | 2d6 + 3 |
| 5 | 2d4 | 11 | 2d8 + 2 |
| 6 | 2d4 + 1 | 12 | 2d8 + 3 |
| 7 | 2d6 | 14 | 3d8 |
| 8 | 2d6 + 1 | 18 | 4d8 |

### 2.3 Bosses, rivals and swarms

**Bosses.** A Boss is the whole encounter (§4).

- **Turns.** A Boss draws its hand, plus **1 card for every two heroes** (round up). It ignores the 3-card limit and
  takes a full turn on every card. Spend a **blue Dread chip** to give it one more turn at the end of the round (core rules §6.1,
  §6.8).
- **One attack a turn.** On each turn a Boss can Move and attack **once**. It gets its many attacks from its many cards.
- **Tough.** A Boss takes **half damage** (round down) from everything until a hero **uses its counter**. Knowing the
  counter isn't enough. From then on it takes **full damage for the rest of the fight**.
  - Before that, only an **all in** or a **crew all in** deals full damage. A critical is halved like any other hit.
  - **Tell the table the first time** you halve their damage: "It hardly seems to feel that." It's their hint that there is
    something to find.
  - A Boss with no counter written takes full damage from the start, so write one.
- **Phases.** At **half Grit** the Boss enters a new phase: it transforms, changes the battlefield, or reveals its Spark.
  The change happens **at once** and uses no turn. It gains no Grit unless its block says so, and it changes phase
  **once** unless its block lists more.
- **Telegraph the new phase.** Give the table something it can see coming and plan around, such as an attack shown a
  turn early, a rising tide, or a door about to close.

**A Boss's numbers.** Aim for a fight of **4 to 5 rounds**. Multiply the Grit by the number of heroes. Take the
DCs from §2.2, and at low levels add a point or two to the Defense there:

| Party level | Grit per hero | For 4 heroes | Damage of one attack |
|---|---|---|---|
| 1–2 | 55 | 220 | 3d8 |
| 3–5 | 80 | 320 | 3d8 + 2 |
| 6–10 | 80 | 320 | 3d8 + 3, or 3d8 + 4 |

- **Another party size.** The Bosses written in this guide and in the app are for **4 heroes**. For 3 or 5, use the Grit per
  hero. In a fight in the app, *Size for one more character* and *Size for one fewer* do it, until the Boss is hurt.
  Leave the damage alone: a smaller party already faces fewer cards. Allies don't count.
- **A big attack,** shown a turn early, does one die more (**4d8**).

*(Design note: from the [combat simulator](../tools/combat-sim/results/2026-12-29-sturdier-bosses.md). The Pocketwarden's row
is tested in full. From level 3 the heroes are estimates, and levels 6–8 are filled in between them.)*

**Counters.** Every Boss and rival has a **counter**: one thing the heroes can do that changes the fight. Any other foe has one only if
its block says so. Heroes earn it (core rules §6.2). No chip reveals it.

- **Write four things:** what the counter is, what it does, the skill that studies it (Insight, Notice, Arcana or Nature), and **three clues**.
- **Studying** is an Action and a Test: DC **16** for a Boss, or a rival in its final fight, and **12** for any other foe. A Success or a
  Success at a cost earns 1 clue and a Strong success 2. At **3 clues**, tell the table the counter.
- **Give a clue as something they see,** never as a rule: "He holds his coat shut when he's jostled."
- **Plant clues before the fight.** A level 1 party with a Test bonus of +5 needs about 3.7 Actions to find a Boss's counter from
  nothing, and 2.5 with one clue in hand. Put one or two in the scenes that lead there.
- **Give 1 clue for free** the first time the foe changes phase, and 1 if someone hits the counter by luck.
- **Let a good guess work.** Clues inform the players and never unlock anything.
- **Make it matter.** What a counter does lasts until the end of the foe's next turn unless its block says otherwise. Using
  it on a Boss also stops the Boss being **Tough**, and that lasts for the rest of the fight.

The starter adventure's Boss has his in his block (§3). These are the bestiary's other Bosses. Each has 320 Grit, for 4 heroes:

| Boss | Study with | Clues | Counter | Until the end of its next turn |
|---|---|---|---|---|
| **Queen of the Upside Lake** | Notice or Arcana | The lake ripples each time her bell rings · She never lets go of it · When it's muffled, water drips the right way | **Silence her bell:** an Action in Reach, Athletics or Craft DC 14 | *Upside Court* stops, and she can't use her Dread abilities |
| **The Unraveler** | Arcana or Insight | It never unpicks a promise · It flinches when someone swears an oath · A rule spoken aloud holds a little longer | **Hold it to a rule:** an Action, speak your Oath aloud, Spirit DC 16 | One rule it unpicked comes back, and it can't use its Dread abilities |
| **The Sore Loser** | Insight | He keeps restaging one battle · He corrects anyone who mentions the score · His crown slips when he's laughed at | **Make him admit he lost:** an Action, Presence DC 16 | He can't use his Dread abilities, and if he drops to 0 Grit there is no *Rematch* |

**Rivals.** A rival is a recurring Ember-bearer who advances alongside the party.

- **Build** them as an **Elite one level above the party**, and as a **Boss** for the final fight. Give them a Spark,
  an Oath (often a Dark Oath), a Flame of their own and a counter, which can be the counter to their Spark.
- **At 0 Grit before the finale,** the first time, a rival **escapes** (smoke, a fall, a Reach rift) unless the heroes
  have cut off every exit. They return a tier step closer to Boss.
- **Clashes.** A hero who holds a Grudge against a rival can Clash them (core rules §6.13).

**Swarms.** A swarm is **3–6 Minions acting as one creature**.

- It draws exactly **1 card** and makes **one attack a round**. Each hero it attacks dodges once.
- **Hitting it:** a hit drops **1 Minion**, and a Strong success drops **1 more** (core rules §6.4).
- **Area attacks:** an area attack that hits the swarm (*Shatter*, *Volley*) drops **every Minion** caught in it, since
  each has 1 Grit. A Glancing hit from a weapon drops 1.
- A swarm's block says what changes as Minions drop (Bloatmice: −1 damage each). A swarm down to one Minion is a
  single Minion.

---

## 3. Sample foes

Each sample foe is a normal-sounding thing with one rule of reality broken by the Emberreach
([bestiary list](../docs/lore/bestiary-renames.md)).

### Bloatmice (Minion swarm ×5)

Mice that puff up to the size of a dog when startled.\
Defense 10 · Grit 1 each · Attack DC 11, 1d4 + 1 damage (one attack per swarm) · Moves 2\
*Attributes:* Might −1 · Grace +1 · Wits +1 · Lore −1 · Spirit 0 · Presence −1\
*Traits:* **Deflate.** Each mouse that drops lowers the swarm's damage by 1.

### Grubbin (Standard)

A knee-high scavenger of drift-wreckage, in a teacup helmet.\
Defense 12 · Grit 9 · Attack DC 12, 2d4 damage (spoon-handled spear) · Moves 2\
*Attributes:* Might 0 · Grace +2 · Wits +1 · Lore −1 · Spirit −1 · Presence 0\
*Traits:* **Skulk.** Gains Hidden when in darkness.\
*Dread (white):* **Scald Pot.** Lobs a teapot of boiling tea at a zone. Every hero there dodges vs DC 12 or is **Aflame**.

### Unwoken Sentry (Standard, Soulless)

An automaton the Reach never gave a soul.\
Defense 14 · Grit 14 · Attack DC 12, 2d4 + 1 damage · Moves 1\
*Attributes:* Might +2 · Grace −1 · Wits 0 · Lore 0 · Spirit +1 · Presence −1\
*Traits:* **Last Order.** Immune to poison and fear. **Ringing Shell:** takes double damage from Shatter and other
thunder effects.

### Skiphound (Standard)

An otter-faced hound that runs across water like a skipped stone.\
Defense 12 · Grit 10 · Attack DC 12, 2d4 damage · Moves 3\
*Attributes:* Might 0 · Grace +2 · Wits +1 · Lore −1 · Spirit 0 · Presence −1\
*Traits:* **Pack.** +2 damage if another Skiphound is next to the target.\
*Dread (white):* **Last Bounce.** A hit knocks the target Prone.

### Mistmimic (Standard, Reach Leak, Soulless)

Fog that takes the shape of the last thing it saw.\
Defense 13 · Grit 12 · Attack DC 13, 2d4 cold damage · Will DC 12 · Moves 2, flies\
*Attributes:* Might −1 · Grace +1 · Wits +1 · Lore 0 · Spirit +1 · Presence +2\
*Traits:* **Reach Leak.** At 0 Grit it is dispersed for the scene, not killed. It re-forms later unless a Flamekeeper
casts *Seal the Breach*. **Fog-bodied.** Takes half damage from non-magic weapons.\
*Dread (white):* **Dread Wail.** Every hero in Near range rolls Will vs Will DC 12 or becomes Frightened.

### Paper Admiral (Elite)

A raider in a huge hat folded from stolen, out-of-date charts.\
Defense 14 · Grit 30 · Attack DC 13, 2d6 damage ×2 · Moves 2\
*Attributes:* Might 0 · Grace +2 · Wits +3 · Lore +1 · Spirit 0 · Presence +2\
*Traits:* **Commander.** Allied raiders get +1 damage.\
*Dread (red):* **Parry.** Cancel one hit against the admiral.

### Gale Ray (Elite)

A manta ray that swims the sky currents and dives like a falling sail.\
Defense 14 · Grit 40 · Attack DC 14, 2d6 + 1 sting + 1d4 + 2 · Moves 2, flies\
*Attributes:* Might +2 · Grace +3 · Wits +1 · Lore −1 · Spirit 0 · Presence 0\
*Traits:* **Sky-swimmer.** It can't be knocked Prone.\
*Dread (red):* **Falling Sail.** Line attack. Dodge vs DC 14 or take 2d8 + 3 damage (half on a success at a cost).

### The Pocketwarden (Boss, level 1–2 party; a Flamekeeper and Ember-bearer with a broken Oath)

Defense 14 · Grit 220 · Attack DC 13, 3d8 damage · Will DC 13 · Moves 2\
*Attributes:* Might +3 · Grace +1 · Wits +2 · Lore +1 · Spirit +4 · Presence +3\
*Spark:* **Bottomless** (Oddmark). His pockets have no bottom. This Spark is his alone, not one a hero can pick.
*Traits:*
- **Not Soulless.** He is alive, only chaos-addled.
- **For 4 heroes.** Give him 165 Grit against 3 and 275 against 5 (§2.3).
- **Tough.** He takes half damage until a hero upends and shakes him (§2.3).
- **One attack.** On each of his turns (each card) he can Move and attack **once**, including a turn bought with Dread. His
  attacks are whatever he pulls out (roll a d6, or pick): **1** an anchor, **2** a rowboat, **3** a very angry goose,
  **4** a church bell, **5** a chimney pot, **6** forty spoons.
- **Phase 2: Inside Out.** At half Grit (110) he turns his pockets inside out, at once and without using a turn. He
  gains no Grit.
  - Every zone becomes **Difficult** terrain.
  - **Once a round** he shows a **big attack** face up, aimed at one hero (pull out the biggest thing in the cavern).
    It lands on his **next turn**, on top of his attack: **4d8** damage. The heroes see it coming: they can
    dodge it, Bulwark it, or interrupt with a sleeved card that outranks his.
  - Knocking him Prone takes **Athletics DC 16**.
  - Oswin's redemption Test (§5, Scene 5) gets a **Plunder**.
- **Counter: upend him.** Knock him Prone (any hero can try: an Action, Athletics DC 14, or DC 16 Inside Out), then a
  hero in Reach spends an Action to shake him, with no Test. The island's heart and any pocketed hero fall out, and he
  can't pocket anything until the end of his next turn. He isn't Tough any more, for the rest of the fight.
  - **Study with** Insight or Notice (DC 16).
  - **Clues:** things slip out of his coat whenever he stumbles · he never bends down, not even for something he wants · he holds his
    coat shut when he is jostled.
- **Inside a pocket.** A pocketed hero takes no damage and can't affect anything outside. On their turn they either
  climb out (Athletics or Grace Test, DC 13; an ally in Reach can instead spend an Action to pull, Athletics DC 13) or
  rummage (Wits Test, DC 12) for something useful the GM chooses: a rope, a lantern, a goat.
- **Clash.** As an Ember-bearer he can be Clashed (core rules §6.13) by a hero who holds a Grudge against him.

*Dread (red):* **Pocket It.** Cancel one arrow or spell that hit him. He throws it back with his next attack.
It can't stop a crew all in (core rules §6.7).\
*Dread (red):* **Pocket a hero.** A hero in Reach dodges vs DC 13 or goes in. One at a time.

---

## 4. Building encounters

Budget **threat points** equal to **2 × number of heroes**, adjusted by difficulty:

| Foe | Cost |
|---|---|
| Minion swarm (3–6) | 1 |
| Standard | 1 |
| Elite | 3 |
| Boss | 2 × number of heroes (the boss is the whole encounter) |

- **Easy:** budget × 0.5 · **Standard:** × 1 · **Hard:** × 1.25 · **Deadly:** × 2
- At level 1 with 4 heroes, that's 4, 8, 10 and 16 threat points. Easy costs a party about 15% of its Grit, Standard
  about 30% and Hard about 50% *(simulator, 2026-12-15)*. A party with no healer pays more.
- Add terrain (a burning bridge, a collapsing floor, a lever) to most fights. Give heroes things to *do*.
- **Allies** (core rules §6.10) don't change the budget, so they make a fight easier: they are the heroes' reward.
  To keep a fight as hard, add each ally's threat cost to the budget.

---

## 5. Starter one-shot: *The Pocketwarden* (level 1, 3–4 hours)

*Ready to run in the [playtest packet](../playtest/v0.32/pocketwarden.md), and in the app as a
[built-in adventure](../data/adventures/pocketwarden.json). Change all three together. This is the summary.*

**The truth:** **Hollis** was Brindlecross's heart-warden, a **Flamekeeper** and Ember-bearer sworn *"I will never
leave the heart untended."* Years ago he left it to find a child lost in a storm. The child, **Oswin**, lived, but the
Oath broke and chaos has been taking Hollis since. Three nights ago, remembering he must never leave the heart
untended, he put it in his bottomless pocket. Without its heart the island is freezing, drifting faster every hour, and
the Reach is leaking through the hole the heart left. Oswin is now the shrine-keeper, and a Flamekeeper too.

| NPC | Might | Grace | Wits | Lore | Spirit | Presence |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Elder Maren | −1 | 0 | +1 | +1 | +2 | +1 |
| Oswin | −1 | 0 | 0 | +2 | −1 | 0 |
| The children | −1 | +1 | +1 | −1 | 0 | −1 |

### The Drift track
The island is sliding toward a **hail front**, a *Hammerhail*: a storm that throws hailstones the size of houses. Track it from **0 to 6**, up 1 at the end of each scene, at each short
rest, and if the heroes fight the Grubbins. At **2** the island lurches (Athletics Tests take a Peril until the end of
the next scene), at **4** hail falls down the vent, and at **6** the front hits (*Hail through the roof*, Scene 5). A
party that moves straight through reaches the boss at 4 or 5.

### Spark moments
Plan at least one place where each hero's Spark can shine: Threadweave ropes the party down the shaft, Idle slows a
hailstone, Null pockets something from the Pocketwarden. A Spark moment needs no rule: a fair use of the Spark works.

### Scene 0: Caught in the drift (arrival)
- The heroes' boat is dragged in the wake of an island moving far too fast, toward a grey wall of storm.
- **Riding the wake in** is a **group Grace Test (DC 12)**; a Driftchaser or a Wayflame gives a Plunder. If fewer than
  half succeed, the boat is wrecked: every hero takes **1d4** and the party loses its boat. A clever plan or a Spark
  works too.

### Scene 1: The cold village (social / investigation)
- **Elder Maren** (Friendly) offers 50 silver each and the hearth-blessing (a free long rest in Brindlecross for
  ever), and lends the shrine's **Wayflame**.
- **Oswin** (Wary) was the child. A DC 12 Insight Test spots the lie, and a DC 12 Persuade or Intimidate Test gets the
  story. He hands over Hollis's **Tether** (it always points to the heart) and his **warden's seal**, and asks to come.
- **The children** saw a man in a long coat pocket the shrine lamp.
- **Oswin underground** doesn't fight. He moves on the turn of the hero leading him, and Hollis never attacks him.

### Scene 2: The vent (a strange climb and a skirmish)
- Gravity in the shaft has come loose and flips in patches. Group **Athletics** Test (DC 12); anyone who fails takes
  1d6, and if fewer than half succeed the party lands scattered. A rope, a Spark or a plan gives a Plunder, and anyone
  who spots that the patches move in a slow circle skips the Test.
- **Encounter (Easy):** Bloatmice swarms and a Grubbin (2 + 1 for 3 heroes, 3 + 1 for 4, 3 + 2 for 5).

### Scene 3: The leak (a Reach Leak)
- The hall above the heart's hollow. Each round, roll a d6 for the rule that breaks: **1–2** gravity tips sideways
  (moving costs double, anyone can run on the walls), **3–4** cards play lowest first, **5–6** no sound
  (spells and Tests that need speaking take a Peril).
- A **Mistmimic** (a Reach Leak) wears Hollis's shape. Dispersed, it re-forms in the boss fight on **round 3** unless a
  Flamekeeper seals the crack with *Seal the Breach*.
- The **Unwoken Sentry** by the door wakes if the Tether comes within Near. The warden's seal makes it stand aside; a
  DC 14 Craft or Arcana Test deactivates it, and failure wakes it.

### Scene 4: The Grubbin camp (choice)
- Four Grubbins, kept warm by a sliver of the heart in a lantern, serve the Pocketwarden so he won't pocket them
  again. Talking them round (Wary → Friendly) makes them allies or guides; fighting them is an Easy encounter for four
  heroes (4 threat, §4), but it costs them their allies and moves the Drift up 1.
- **As allies** (core rules §6.10): each hero can take one into the boss fight. It acts on one of that hero's cards each round, attacks
  and dodges at d20 + 2, and flees at 0 Grit. Guides give away the counter, worth all 3 clues: upside down, he can't keep
  hold of anything.

### Scene 5: The Pocketwarden (boss)
- A cavern heaped with everything Hollis ever pocketed. **Junk drifts** are Difficult terrain; **chains** swing a
  hero to the hollow (Athletics DC 12).
- **Hail through the roof** (Drift 6 only): each round a barrel-sized hailstone lands in a random zone (d4); everyone
  there dodges vs DC 12 or takes 2d6. In Hollis's zone, he pockets it and throws it next.
- **The heart** can't be touched until he's shaken. Then a hero in Reach of it can spend their Action on a **Spirit
  Test (DC 14)**: each success deals 10 radiant damage to Hollis, and the Tether gives a Plunder. Hollis can give up
  his attack to pocket it again.
- **Redemption:** once the heart is out and Oswin is in Reach of Hollis, a hero can spend an Action on a **DC 14
  Presence Test** to make Hollis recognize him (with a Plunder once he is *Inside Out*). On a success the fight ends,
  his Oath is reignited (core rules §8.3) and he is the shrine's guardian again.
- **Tough:** he takes half damage until they upend and shake him (§2.3, §3). Say so on the first hit.
- **Inside Out** (half Grit): every zone turns Difficult, and once a round he shows a big attack a turn before it lands
  (§3). Give the table time to plan around it.
- **A Clash** puts all of his cards on one hero and shuts everyone else out, so warn the player first.
- **Victory,** by redemption or by dropping him to 0 Grit: the heart goes home and the island settles. At Drift 6, half
  the harbour is smashed, but nobody died.

### Rewards
- Everyone goes up to **level 2**. Oswin gives the party the **Brindlecross Tether**.
- Each hero rolls a d8 on the table below, or takes an *Ember Charm* (once per session, recover 1 Ember).

| d8 | From the Pocketwarden's pockets |
|:---:|---|
| 1 | A goat. It follows you everywhere and eats one rope a week |
| 2 | A lighthouse lens. Focuses any light into a beam that reaches Extreme range |
| 3 | A coat that's warm in any weather, with one ordinary pocket |
| 4 | A ship's anchor that weighs nothing until you drop it |
| 5 | A teapot that's always hot. Once per long rest, one cup recovers 1d6 Grit |
| 6 | A map of an island that hasn't existed for forty years |
| 7 | Forty silver spoons: 40 silver, or a very good throw |
| 8 | A stopped pocket watch. Once per adventure, hold it up to gain a Plunder on your hand Test (core rules §6.1) |

### Follow-up hooks
- A creased letter in one pocket, signed **"the Snuffers,"** offers to take off Hollis's hands "anything you can't bear
  to put down. A light that never goes out, for instance." Who else have they written to?
- An adventurer climbs out of another pocket, very cross, who thinks it's still the year they went in.

---

## 6. Between adventures

The rules are in core rules §8.5–§8.7. This is how to run them.

### 6.1 Running a journey

Plan a journey as **legs**, not a map. Three to five legs is a journey that matters; one leg is a trip.
For each leg decide one thing only: what is interesting about it. Then let the party pick a pace and roll
one Travel Test (core rules §8.5).

- **Say the cost before they choose.** "Forced gets you there before the tide turns, but you'll arrive
  tired." A pace is a real decision only when they know what it buys.
- **Keep a leg to a few minutes.** One roll, one outcome, one image of the road. If you want a scene on
  the way, that is a scene, not a Test.
- **"Lost" is a day, not a dead end** — it costs the party Supply and time, so never let it stall the story.
- **Spend a Success at a cost.** An encounter costs them Grit and Ember; an extra Supply roll costs them
  food. Pick the one the party can least afford right now.
- A fresh **d8 Supply die lasts about 9 days** of travel, so a journey over a week long is a genuine threat
  to a party that did not Restock.
- A **Driftchaser** with *Dead Reckoning* (core rules §4.5) is never lost — their failed Travel Test is a success at a
  cost instead, so they still arrive — and skips the first Supply roll of each leg. Expect that player to
  carry the journey, and give them the spotlight for it.

### 6.2 Running a downtime turn

Say how much time passes before you ask what anyone does. "Three weeks until the thaw" is a budget, and the
table plans against it.

- Go **round the table once per week** and have each hero name one activity (core rules §8.6). Resolve them together,
  not one hero at a time, so nobody waits.
- **Work earns about 7 silver a week.** That is the floor the economy sits on: it makes a 100-silver Upgrade
  about fourteen hero-weeks, so towns get built out of adventure loot, not wages.
- **Carouse is your hook.** An Attitude step is also a reason for that NPC to appear next adventure.
- **Pursue your Oath is the one to say yes to.** Ask what the hero does, then give them a real step forward
  or a real obstacle. An Oath nobody can advance stops meaning anything.

### 6.3 Growing the hearth-town

Keep the town's Upgrade list where the players can see it; an unseen goal is not a goal.

- **Offer the town early**, around level 2–3, once the party has somewhere they return to.
- **Shrine and Stores pay off during play** (Wounds and Supply), so parties take them first. **Walls** pays
  off only when you threaten the town, so threaten it.
- **Wayhouse shortens every later journey** by a leg. Give it to a party whose campaign has spread out.
- A town the party built is a thing to lose. Putting it in danger is the strongest hook you have.
