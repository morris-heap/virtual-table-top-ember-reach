# Emberreach — Spark Catalogue (v0.9)

> First pass. All numbers are placeholders until playtesting. Rules for using Sparks are in the Core Rules, §10.

Each entry lists its type, Attribute, Tricks (Kindled), Techniques (Burning), Ignited Feat, cost and counter.
Spark Tests are **d20 + Attribute + stage** (Kindled +1, Burning +2, Ignited +3).

---

## Building a Spark

Every Spark effect is built from the same pieces, so GMs and players can make new Sparks that stay balanced,
and the VTT can check them. Price each effect from the menu below, then keep it within its tier's budget.

### Effect menu

| Piece | Option | Points |
|---|---|---|
| **Range** | Reach or Near | 0 |
| | Far | 1 |
| | Extreme | 2 |
| **Targets** | One creature or object | 0 |
| | Each extra target | 1 |
| | Every foe in one zone, in a cone out to Near, or in a line out to Far | 2 |
| **Damage** | Each damage die (d8 for one target, d6 for several) | 1 |
| **Healing** | Each 1d6 Grit recovered (add the Spark's Attribute for free) | 1 |
| | Remove 1 Wound | 3 |
| **Conditions** | Minor: Prone, push 1 zone, drop a held item, Peril on next Test | 1 |
| | Major: Grabbed, Rooted, Blinded, Frightened | 2 |
| | Severe: Stunned, or control a foe's Move or Action | 4 |
| **Protection** | +1 Dodge or Will for the scene, or a Plunder on an ally's next Test | 1 |
| | +3 Dodge against one attack (Reaction) | 1 |
| **Movement** | 1 extra zone | 1 |
| | Move in any direction: climb, swing, fly | 1 |
| | Reach any zone within Far, or teleport | 2 |
| **Utility** | Small: open a latch, make light, fetch an object, catch a fall | 1 |
| | Large: reshape a zone, raise a wall, cross a chasm | 3 |
| **Duration** | Instant, or until the end of the target's next turn | 0 |
| | Until the end of the scene | +2 |
| **Rolling** | A Plunder on the Spark Test | 1 |
| | One Spark Test against each target, instead of one for all of them | 2 |
| **Life** | Clear one Wound slot and rise from Down (yourself) | 3 |
| | Control when a creature acts: extra turns, or turns it loses | 4 |

Conditions that a target can escape with a Test (like Bind's escape DC) cost no extra.

### Budgets by tier

| Tier | Budget | Rules |
|---|---|---|
| **Trick** | 1 point | Deals no damage of its own, though it may shape how you already fight (*Carapace*'s d8 unarmed strikes). At will. Fast action, Reaction, or Action if it attacks or harms |
| **Technique, 1 Ember** | 3 points | |
| **Technique, 2 Ember** | 5 points | |
| **Technique, 3 Ember** | 7 points | |
| **Ignited Feat** | 10 points | May also use one **world-scale** effect off the menu (a ship, a battlefield, a mountain), with GM approval |

A Spark should have **2–3 Tricks**, **3–5 Techniques** and **one Ignited Feat** with 2–3 options.

**A Trick may be a Reaction** (Core Rules §10.3) when it answers something another creature does, like Threadweave's
*Lifeline*. A Reaction Trick costs no extra points, uses your one Reaction for the round, and never attacks or harms
a foe — that would cost your Action instead.

**The budget is a design-time check, not a rule in play.** It is here so that we, and a GM writing a Spark, can see
whether a new effect is in line with the others. Nothing in the app enforces it: the VTT stores an effect's pieces
and may total them for review (see *For the VTT* below), but it never refuses a Spark for going over, and no player
ever spends or counts points at the table.

### Cost and counter modifiers

Harsh costs and common counters buy more power. Apply the total to **every Technique's** budget.

| Modifier | Points |
|---|---|
| **Light cost:** a short-lived Peril or a few points of Grit | +0 |
| **Heavy cost:** lasts the scene, or stacks as you use it | +1 |
| **Brutal cost:** Wounds, lost memories, lasting change | +2 |
| **Common counter:** turns up often (fire, rain, cold, light) | +1 |
| **Uncommon counter:** turns up sometimes (salt, oil, loud noise) | +0 |
| **Rare counter:** hard to find or set up | −1 |

### Worked example: Threadweave

Threadweave's cost (Numbness) stacks, so it's **Heavy (+1)**. Its counter (fire) is **Common (+1)**. Its
Techniques get **+2**: 5 points at 1 Ember, 7 at 2 Ember.

| Effect | Pieces | Points | Budget |
|---|---|---|---|
| Bind (1 Ember) | Near (0), Grabbed with escape (2) | 2 | 5 |
| Stitch (1 Ember) | 2d6 + Grace healing (2) | 2 | 5 |
| Web Line (1 Ember) | Reach Far (2), any direction (1) | 3 | 5 |
| Snare Net (2 Ember) | Zone (2), Rooted (2) | 4 | 7 |
| Puppet Strings (2 Ember) | Push 1 zone (1), drop item (1) | 2 | 7 |
| Bind the Ember (Feat) | Far (1), control Move and Action (4) | 5 | 10 |

Threadweave runs under budget on purpose, leaving room for Resonance (Core Rules §10.3.1) and playtesting.

### For the VTT

Store each effect as its pieces (range, targets, damage, healing, conditions, protection, movement, utility,
duration), not as prose. The VTT can then total the points, compare them with the tier's budget, and flag
anything over it for GM review.

---

## Threadweave

*Oddmark · Attribute: Grace*

Glowing threads spill from your fingertips. They tie, pull, bind and mend anything you can reach with them.

### Kindled: Tricks (no Ember)

- **Tug** (Fast): yank a loose object (up to about 5 kg) from Near into your hand, or pull a lever, rope or latch.
- **Tripline** (Action): Spark Test vs the Defense of a foe in Near. On a hit, it falls Prone.
- **Lifeline** (Reaction): when an ally within Near falls or is pushed, catch them. They stay where they are and
  don't fall Prone.

### Burning: Techniques

- **Bind** (Action, 1 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, it's Grabbed in threads
  (escape DC 10 + your Grace + stage).
- **Stitch** (Fast, 1 Ember): sew a wound shut. An ally in reach recovers 2d6 + Grace Grit.
- **Web Line** (Fast, 1 Ember): swing or climb to any zone within Far that you can see, even straight up.
  Difficult terrain doesn't slow you.
- **Snare Net** (Action, 2 Ember): pick a zone within Near and make one Spark Test against every foe there.
  Each foe whose Defense you beat is Rooted until the end of its next turn.
- **Puppet Strings** (Action, 2 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, it moves
  1 zone where you choose and drops what it's holding.

### Ignited Feat: the Loom of the World

*Action, spend 3 chips, plus the cost.* Choose one:

- **Mend:** stitch a broken structure whole, up to the size of a ship: a sinking hull, a collapsing bridge,
  a shattered wall.
- **Seam:** sew two points within Far together: a bridge between cliffs, a chasm closed, a door shut for good.
- **Bind the Ember:** tie a thread to the Ember of one foe within Far and make a Spark Test vs its **Defense**,
  with a Peril. On a hit, you control its next Move and Action. On a miss, it's Rooted until the end of its
  next turn.

### Cost: Numbness

Each Technique takes feeling from your fingers. Take a Peril on Tests that need fine hand work (Sleight, Ranged,
Craft) until the end of your next turn. More Techniques in the same scene stack it (d4 → d6 → d8). After an
Ignited Feat, the Peril lasts until the scene ends.

### Counter: Fire and oil

Fire, or a blade soaked in oil, cuts threads instantly: Bind, Snare Net and Puppet Strings end at once. While
you're Aflame, or in a zone with open fire, your Tricks and Techniques don't work.

### All in example

*Thousand-Needle Seam.* You push in every chip and every thread fires at once, stitching your foe to the ground
(core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Threadweave lets them... |
|---|---|
| Anchor | Use Bulwark on an ally within Near by yanking them behind the shield |
| Reachblade | Snatch a foe's weapon mid-swing with Tug |
| Rifter | Run spells along threads to hit two targets |
| Flamekeeper | Stitch body and soul together for stronger healing |
| Driftchaser | Leave threads as tripwire traps |
| Silvertongue | Lift a purse or plant a letter from across the room |
| Kilnheart | Weave a swallowed mineral's effect into Bind |
| Riptide | Pull foes in from Near instead of reach |
| Longshot | Tie threads to arrows and reel them, and the foe, back in |

---

## Soup

*Wildflux · Attribute: Lore*

Matter loosens at your touch. Solids slump into something warm, thick and faintly seasoned, and you know — without
being told — exactly what it would taste like.

### Kindled: Tricks (no Ember)

- **Ladle** (Fast): turn small things you touch into soup. About what you can hold in two hands: a lock, a dagger,
  a plank, a bowl of gravel.
- **Taste** (Fast): sip a mouthful of anything you've souped and learn one true thing about what it used to be —
  who held it, what it was for, what it was hiding.

### Burning: Techniques

- **Pour** (Action, 1 Ember): soup a bigger thing within Near — a door, a cart wheel, a suit of armor a foe is
  wearing. A foe whose armor is souped has −2 Defense until the scene ends.
- **Broth** (Fast, 1 Ember): your soup nourishes. An ally who drinks recovers 2d6 + Lore Grit, and their Supply
  die steps back up one (to a maximum of d8).
- **Slick** (Action, 1 Ember): pour a zone within Near into shin-deep soup. It's Difficult terrain until the scene
  ends, and a foe entering it takes a Peril on its next Test.
- **Quench** (Action, 2 Ember): soup the ground under one foe in Near and let it set. Spark Test vs its Defense.
  On a hit, it's Rooted until the end of its next turn and drops what it's holding.
- **Reduce** (Action, 2 Ember): boil a zone's soup down to nothing. Everything souped in that zone is simply gone,
  and anything standing in it falls Prone.

### Ignited Feat: the Great Pot

*Action, spend 3 chips, plus the cost.* Choose one:

- **Hull:** soup a wall, a gate or a ship's hull, up to the size of a ship, and let the whole thing slump.
- **Setting:** solidify soup you've already made into anything of that volume: a bridge, a raft, a door, a wall,
  a staircase. It holds for the scene, then slumps again.
- **Cauldron:** flood every zone within Far with boiling soup. Spark Test vs the Defense of each foe there; each one
  you beat takes 3d6 damage and is Rooted until the end of its next turn.

### Cost: Always hungry

Souping takes the substance out of you as well. Your Supply die steps down one after each Technique, and while your
Supply die is below d8 you take a Peril on Might and Grace Tests. After an Ignited Feat it drops to **out**.

### Counter: Salt

Salt sets soup instantly. A handful thrown on a souped thing fixes it where it is, and a salt-crusted blade or a
salt line can't be souped at all. In a zone of spilled salt, or standing in seawater, your Tricks and Techniques
don't work.

### All in example

*Everything in the Pot.* You push in every chip, and the room — floor, doors, the foes' armor and the foes'
footing — goes to soup at once (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Soup lets them... |
|---|---|
| Anchor | Soup the ground a charging foe crosses, so Bulwark catches it already stumbling |
| Reachblade | Soup the edge of a foe's shield mid-parry |
| Rifter | Pour a spell into the broth so whoever drinks carries it |
| Flamekeeper | Make Broth a sacrament that heals body and Oath together |
| Driftchaser | Read a trail from one taste of souped mud |
| Silvertongue | Soup a lock, a seal or a ledger, then set it back wrong |
| Kilnheart | Soup a swallowed mineral into something the whole party can drink |
| Riptide | Turn a wave into broth and ride it |
| Longshot | Soup an arrowhead so it slumps through armor |

---

## Foulwind

*Wildflux · Attribute: Presence*

Something is deeply wrong with the air around you, and you have learned to aim it.

### Kindled: Tricks (no Ember)

- **Reek** (Fast): a stench that clears a room; foes gag. Anyone in Reach who can smell takes a Peril on their
  next Test.
- **Waft** (Fast): push your stench to one creature within Near instead, or pull it back into yourself so nobody
  smells a thing for a few minutes.

### Burning: Techniques

- **Choke** (Action, 1 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, it's Frightened until the end
  of its next turn — it cannot bear to stay near you.
- **Shroud** (Fast, 1 Ember): thicken the cloud into cover in your zone. Attacks from outside it take a Peril until
  the end of your next turn.
- **Blast** (Fast, 1 Ember): vent downward hard enough to throw yourself 2 extra zones in any direction, including
  straight up.
- **Miasma** (Action, 2 Ember): fill a zone within Near. Make one Spark Test against the Resolve of every foe there;
  each one you beat is Blinded until the end of its next turn, eyes streaming.
- **Souring** (Action, 2 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, every ally's next Test
  against it gains a Plunder: it is too busy retching to watch them.

### Ignited Feat: the Long Gust

*Action, spend 3 chips, plus the cost.* Choose one:

- **Fill the Sails:** raise a wind that drives a becalmed ship for a day, or carries the party across one leg of a
  journey with no Travel Test.
- **Rout:** fill every zone within Far. Spark Test vs the Resolve of each foe there; each one you beat is
  Frightened until the scene ends and must spend its next Move getting away from you.
- **Clear the Air:** blow one zone utterly clean — smoke, gas, fog, airborne Reach Leak, every lingering cloud —
  and hold it clean for the scene.

### Cost: Everyone smells you

The wind does not forget whose it was. After a Technique you take a Peril on Presence Tests and cannot Hide for
the rest of the scene. After an Ignited Feat, no one in the party can Hide for the scene either.

### Counter: Strong wind or rain

Open wind scatters your cloud and hard rain beats it to the ground. On a deck in a gale, in heavy rain, or in a
zone with a strong draught, your Tricks and Techniques don't work.

### All in example

*The Whole Reeking World.* Every chip goes in and the stench rolls out to the horizon: nothing within sight will
stand its ground (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Foulwind lets them... |
|---|---|
| Anchor | Hold a line no foe will willingly approach |
| Reachblade | Open with a gust that makes a foe flinch into the blade |
| Rifter | Carry a spell downwind to a target it couldn't otherwise reach |
| Flamekeeper | Blow a Reach Leak's taint out of a room before sealing it |
| Driftchaser | Smell a trail backwards through the cloud |
| Silvertongue | Empty a room of everyone but the one person they want |
| Kilnheart | Vent a swallowed mineral's fumes as a weapon |
| Riptide | Raise a squall that drives a boat and chokes its crew |
| Longshot | Steady a shot in the one still pocket of their own wind |

---

## Null

*Wildflux · Attribute: Lore*

There is a hole in the world that follows you about. You have stopped asking where the things you drop into it go.

### Kindled: Tricks (no Ember)

- **Pocket** (Fast): hide small things in a pocket of void. They weigh nothing and nobody finds them; you can hold
  about an armful in there.
- **Safekeeping** (Reaction): when something would be taken from your hand — disarmed, pickpocketed, snatched — drop it
  into the void instead. It comes back to your hand on your next turn.

### Burning: Techniques

- **Step** (Fast, 1 Ember): walk through the void to any zone within Near that you can see, even through a wall or
  a locked door.
- **Swallow** (Reaction, 1 Ember): when an attack, arrow or spell targets you or an ally within Near, open the void
  in front of it. The target gets +3 Dodge against that one attack.
- **Hollow** (Action, 1 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, it's Blinded until the end of
  its next turn — the void takes what it was looking at.
- **Unmake** (Action, 2 Ember): open the void under one object within Near, up to the size of a door, and let it
  fall in. Walls, bars, bridges and bindings go the same way.
- **Severance** (Action, 2 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, it is cut off from the
  Reach until the end of its next turn: no spells, no Techniques, no Ember.

### Ignited Feat: the Open Rift

*Action, spend 3 chips, plus the cost.* Choose one:

- **Erasure:** tear a rift in one zone within Far. Anything that falls in is gone for good. Make a Spark
  Test vs the Defense of each creature there. On a hit it's taken; on a miss it's thrown to an adjacent zone and falls
  Prone.
- **Silence:** cut every foe within Far off from the Reach until the end of their next turn.
- **Doorway:** open a hole from here to any place within Far that you have seen. The whole party can walk through
  before it closes.

### Cost: The void takes something

Each Technique costs you a piece of yourself for the scene: your warmth (you take a Peril on Tests to endure cold
or exhaustion) or your voice (you cannot speak, cast with spoken words, or use Presence skills). Choose which as
you use it. After an Ignited Feat, both go, and they stay gone until the scene ends.

### Counter: Bright, holy light

The void will not open where it can be seen into. In direct sunlight, in consecrated Flamekeeper light, or in a
zone lit by a burning Ember, your Tricks and Techniques don't work.

### All in example

*The Last Door.* Every chip, and the hole opens wide enough to take a wall, a bridge or an argument out of the
world entirely (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Null lets them... |
|---|---|
| Anchor | Put the void where the blow was going to land |
| Reachblade | Step behind a foe mid-swing and finish the stroke there |
| Rifter | Fold a spell's path so it arrives from nowhere |
| Flamekeeper | Drop a Reach Leak's dispersed remains into the void before it re-forms |
| Driftchaser | Carry the whole party's packs in a pocket across a hard leg |
| Silvertongue | Make one object, one letter or one witness simply not be there |
| Kilnheart | Store a swallowed mineral in the void and draw it back mid-fight |
| Riptide | Open a hole in a wave and walk the seabed |
| Longshot | Fire into the void and out again behind the target |

---

## Rebirth

*Skinfire · Attribute: Spirit*

Your wounds burn instead of bleeding. The fire is not kind, but it is yours, and it keeps bringing you back.

### Kindled: Tricks (no Ember)

- **Emberblood** (Fast): flames pour from your wounds and slowly heal you or an ally. You or an ally in Reach
  recovers 1d6 + Spirit Grit; use it once a scene.
- **Warmth** (Fast): hold the fire steady in your palm. It lights a zone, keeps the cold off the party, and lights
  a torch, a fuse or a signal.

### Burning: Techniques

- **Pyre** (Action, 1 Ember): Spark Test vs the Defense of a foe in Reach. On a hit, it takes 2d8 damage as your
  wounds flare into it.
- **Wings** (Fast, 1 Ember): burning wings carry you to any zone within Far, in any direction, including straight
  up. You can hover for a round.
- **Cauterize** (Fast, 1 Ember): burn a wound closed. An ally in Reach recovers 2d6 + Spirit Grit, or removes one
  Wound if they have no Grit missing.
- **Flashover** (Action, 2 Ember): burst outward. One Spark Test against the Defense of every foe in your zone; each
  one you beat takes 2d6 damage and is Blinded until the end of its next turn.
- **Rise Again** (Reaction, 2 Ember): when you go Down, come straight back up: clear one Wound slot and set your
  Grit to your Spirit + your stage. Once per adventure.

### Ignited Feat: the Phoenix

*Action, spend 3 chips, plus the cost.* Choose one:

- **Immolation:** become fire for a round. You cannot be harmed by anything but your counter, you move in any
  direction, and every foe whose zone you pass through takes 2d8 damage.
- **From the Ashes:** when you go Down, your body bursts into a blaze: every foe within Near takes 3d8 damage. At
  the end of the round you rise with half your maximum Grit and one Wound slot cleared.
- **Pass the Flame:** bring a fallen ally back. A hero who went Down this scene rises with half their Grit and one Wound
  slot cleared.

### Cost: Each rebirth changes you

Fire takes something to give something. After each Technique you lose a small thing — a memory, a name, a face, a
scar that was yours. The GM names it. After an Ignited Feat you lose something you would have missed: write it on
your sheet, and it does not come back.

### Counter: Water, or no fire to rise from

You need something to burn. Soaked through, submerged, in heavy rain, or in a zone with no air, your Tricks and
Techniques don't work, and *Rise Again* and *From the Ashes* do nothing.

### All in example

*Everything Burns Once.* Every chip goes in; you let the fire have all of it at once, and whatever is left standing
afterwards is standing in ash (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Rebirth lets them... |
|---|---|
| Anchor | Make the shield itself glow hot enough that foes won't close |
| Reachblade | Set the blade alight from their own wounds |
| Rifter | Burn a spell hotter by feeding it their blood |
| Flamekeeper | Carry a true flame where a Flamekeeper's own has gone out |
| Driftchaser | Light a signal fire that burns in rain |
| Silvertongue | Walk out of a burning room unmarked, and be believed |
| Kilnheart | Smelt a swallowed mineral in their own chest |
| Riptide | Boil the water around them to steam |
| Longshot | Send an arrow that burns until it hits |

---
## Shrimpfist

*Skinfire · Attribute: Might*

Your arms are not quite arms any more. The shell is bright, banded and far too hard, and when you strike, the water
and the air crack before your fist does.

### Kindled: Tricks (no Ember)

- **Carapace** (Fast): your arms become armored claws that crack stone. Unarmed strikes deal d8 damage and count as
  a weapon, and you have +1 Dodge while they're out.
- **Snap** (Fast): a crack loud enough to be heard three zones off — shatter a lock, a shell, a frozen hinge, or
  signal the party.

### Burning: Techniques

- **Shockwave** (Action, 1 Ember): Spark Test vs the Defense of a foe within Near. On a hit, it takes 2d8 damage
  from a punch that never touched it.
- **Cavitation** (Action, 1 Ember): Spark Test vs the Defense of a foe in Reach. On a hit, 2d8 damage, and it's
  pushed 1 zone and drops what it's holding.
- **Brace** (Reaction, 1 Ember): when an attack hits you, set your claws against it. Take half damage from it,
  rounded down.
- **Concussion** (Action, 2 Ember): one Spark Test against the Defense of every foe in a line out to Far. Each one
  you beat takes 2d6 damage and is Prone.
- **Pistol Strike** (Action, 2 Ember): Spark Test vs the Defense of a foe in Reach, with a Plunder. On a hit, 3d8
  damage. The sound alone cracks nearby stone, glass and ice.

### Ignited Feat: the Breaking Sea

*Action, spend 3 chips, plus the cost.* Choose one:

- **Hullbreaker:** one punch splits a ship, a gate, a wall or a frozen harbour. Anything structural within Reach
  comes apart.
- **Thunderclap:** one Spark Test against the Defense of every foe within Far. Each one you beat takes 3d8 damage,
  is Stunned until the end of its next turn, and is pushed 1 zone.
- **True Colors:** see colors no one else can for the rest of the scene. You see through illusion and disguise,
  spot every hidden creature within Far, and perceive other Embers and Sparks for what they are.

### Cost: Hands crack

The shell splits where it strikes. Take 1d4 Grit after each Technique, and the cracks don't close until you rest.
After an Ignited Feat, take 1d4 Grit and a Peril on Tests needing fine hand work until the scene ends.

### Counter: Cold

Cold makes the shell brittle. In freezing water, in snow, in a zone chilled by Deep ice or winter wind, your Tricks
and Techniques don't work.

### All in example

*One Punch, One Harbour.* Every chip, every ounce of shell: the strike goes out through the foe, the wall behind it
and the ice beyond that (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Shrimpfist lets them... |
|---|---|
| Anchor | Make Bulwark a counter-punch that staggers whoever hit the shield |
| Reachblade | Crack a foe's guard open, then step through it |
| Rifter | Send a spell along the shockwave to a foe they can't see |
| Flamekeeper | Break a Soulless apart faster than it can re-form |
| Driftchaser | Crack a frozen trail open, or a sealed cave |
| Silvertongue | Make one quiet snap that empties a room |
| Kilnheart | Hammer a swallowed mineral into the strike |
| Riptide | Punch a wave into a wall of spray |
| Longshot | Crack the air so an arrow flies truer through it |

---

## Overdrive

*Oddmark · Attribute: Grace*

The worse it gets, the better you get. You have learned not to wonder what you are spending.

### Kindled: Tricks (no Ember)

- **Redline** (Fast): a surge when you're hurt: for a round you're faster and ignore the pain. +1 zone of Speed and
  no Peril from Wounds until the end of your next turn. Use it once a scene.
- **Read the Room** (Fast): time slows just enough. Until the end of your turn you know which foe is about to move
  and roughly how hurt each one is.

### Burning: Techniques

- **Rush** (Fast, 1 Ember): move 2 extra zones in any direction — up a wall, along a rail, across a rooftop.
- **Follow Through** (Action, 1 Ember): Spark Test vs the Defense of a foe in Reach. On a hit, 2d8 damage, and you may
  move 1 zone afterwards without using your Move.
- **Push On** (Reaction, 1 Ember): when you take damage, keep going. You recover 1d6 + Grace Grit and gain +1
  Dodge until the end of your next turn.
- **Desperation** (Action, 2 Ember): the lower your Grit, the stronger you hit. Spark Test vs the Defense of a foe
  in Reach: 2d8 damage, plus **one extra damage die for each Wound you're carrying**.
- **Afterimage** (Fast, 2 Ember): until the end of your next turn, you're too fast to follow: attacks against you
  take a Peril, and you can pass through foes' zones freely.

### Ignited Feat: the Last Mile

*Action, spend 3 chips, plus the cost.* Choose one:

- **Fight On:** keep fighting for three rounds, whatever it costs. Hits still land and still make Wounds, but
  filling your Wound slots doesn't put you **Down** (§6.6) until the three rounds are up — then you go Down at
  once, with no death roll skipped and no Wound cleared.
- **Blur:** take three full turns in a row before anyone else acts.
- **All at Once:** attack every foe within Near, one Spark Test each against their Defense, 2d8 damage on each hit.

### Cost: You crash afterward

The bill comes due. You lose your next Action after each Technique — not the turn, just the Action. After an
Ignited Feat you lose your whole next turn and take a Peril on everything until the scene ends.

### Counter: Sedatives, sleep, calming poisons

Overdrive needs you wound tight. Drugged, drowsy, poisoned with anything calming, or genuinely at peace, your
Tricks and Techniques don't work.

### All in example

*Nothing Left.* Every chip at once, and everything you had left in the tank with them — the fight ends this round,
one way or the other (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Overdrive lets them... |
|---|---|
| Anchor | Be everywhere the line is thin, one blow ahead of the breach |
| Reachblade | Land the whole flurry before the foe's guard comes back up |
| Rifter | Cast and move in the same breath |
| Flamekeeper | Reach a dying ally two zones further away than they should |
| Driftchaser | Cover a whole leg of a journey in a night |
| Silvertongue | Be out of the room before the question lands |
| Kilnheart | Burn a swallowed mineral all at once instead of over a scene |
| Riptide | Outrun their own wave |
| Longshot | Loose three arrows in the time of one |

---

## Gnaw

*Skinfire · Attribute: Might*

Your teeth keep growing, and the only thing that helps is using them. Fortunately, almost everything is edible if
you are determined enough.

### Kindled: Tricks (no Ember)

- **Chew** (Fast): chew through wood in seconds, and eat wood to heal a little. Eating a good armful recovers 1d6
  Grit; use that once a scene.
- **Grip** (Fast): bite down and hold. You can hang from a beam, a rope or a ledge by your teeth with both hands
  free, and you can't be disarmed of anything you're biting.

### Burning: Techniques

- **Rend** (Action, 1 Ember): Spark Test vs the Defense of a foe in Reach. On a hit, 2d8 damage, and its armor or
  shield is chewed enough to give it −1 Defense for the scene.
- **Through** (Fast, 1 Ember): chew a hole through a wooden wall, a door, a hull, soft metal or bone, big enough to
  crawl through, in a single round.
- **Barricade** (Action, 1 Ember): chew timber to shape fast. Raise a barricade in your zone: it's cover, and foes
  entering the zone find it Difficult terrain, until the scene ends.
- **Lockjaw** (Action, 2 Ember): Spark Test vs the Defense of a foe in Reach. On a hit, 2d6 damage and it's Grabbed
  in your teeth (escape DC 10 + your Might + stage). While you hold it, neither of you can be moved.
- **Splinters** (Action, 2 Ember): spit a mouthful of chewed shrapnel. One Spark Test against the Defense of every
  foe in a cone out to Near; each one you beat takes 2d6 damage.

### Ignited Feat: the Long Hunger

*Action, spend 3 chips, plus the cost.* Choose one:

- **Anything:** chew through anything for the scene — stone, iron, bone, Deep crystal, a ship's keel. One zone's
  worth of it per round.
- **The Dam:** eat your way through a river's dam, a sky current's channel or a mountain pass, and change where the
  water or the wind goes.
- **Devour:** Spark Test vs the Defense of one foe within Reach, with a Plunder. On a hit, 4d8 damage, and you
  recover Grit equal to half the damage dealt.

### Cost: Teeth keep growing

Chewing buys you a day's peace; not chewing costs you. After each Technique you take a Peril on Presence Tests
until you've gnawed something substantial. After an Ignited Feat the teeth grow faster than you can wear them down:
the Peril lasts until you next rest.

### Counter: Ironwood or chew-proofed materials

Some things bite back. Ironwood, salt-cured timber, cold iron and chew-proofed hulls can't be gnawed, and in a zone
built of them your Tricks and Techniques don't work.

### All in example

*Eat the Whole Thing.* Every chip in, and whatever is in front of you — a gate, a hull, a Boss's arm — stops being
in front of you (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Gnaw lets them... |
|---|---|
| Anchor | Chew a shield wall's stakes into the ground in one round |
| Reachblade | Chew a notch in a foe's blade, then break it |
| Rifter | Eat a spell's focus and carry the spell in their teeth |
| Flamekeeper | Chew through a sealed crypt to reach what's inside |
| Driftchaser | Open a path through deadfall nobody else could pass |
| Silvertongue | Remove a door, a lock or a ledger without a sound |
| Kilnheart | Chew a raw mineral small enough to swallow mid-fight |
| Riptide | Chew through a hull below the waterline |
| Longshot | Chew arrowheads out of anything to hand |

---

## Idle

*Oddmark · Attribute: Wits*

Things near you are in less of a hurry than they ought to be. You are not sure whether you slow them down or simply
stop agreeing with their timing.

### Kindled: Tricks (no Ember)

- **Honey** (Fast): slow anything you touch, as if it moved through honey. A door swings shut slowly, a falling cup
  drifts, a thrown knife loses its edge: one object, for a few seconds.
- **Lull** (Reaction): when a creature within Reach moves, make it take the slow way. It moves 1 zone less this
  turn, to a minimum of none.

### Burning: Techniques

- **Drag** (Action, 1 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, its Speed is 0 until the end of
  its next turn.
- **Drift** (Fast, 1 Ember): slow a whole zone within Near. Arrows drift, falling allies float: for the rest of the
  round, ranged attacks into or out of that zone take a Peril, and nobody there takes falling damage.
- **Slack** (Reaction, 1 Ember): when an attack would hit you or an ally within Near, let it arrive late. The
  target gets +3 Dodge against it.
- **Stillness** (Action, 2 Ember): one Spark Test against the Resolve of every foe in a zone within Near. Each one
  you beat is Rooted until the end of its next turn.
- **Lag** (Action, 2 Ember): Spark Test vs the Resolve of a foe in Near. On a hit, it's Stunned until the end of
  its next turn: its turn arrives, finds nothing ready, and passes.

### Ignited Feat: the Long Moment

*Action, spend 3 chips, plus the cost.* Choose one:

- **Nearly Stopped:** choose a zone within Far. Until the end of your next turn, nothing in it moves, acts, falls,
  burns or bleeds. Nothing there can be harmed either.
- **Out of Step:** take your next two turns back to back while everyone else waits.
- **The Slow Hour:** slow one creature within Far to a crawl for the scene. Its Speed is 0, it acts only once every
  other round, and its attacks take a Peril.

### Cost: Drowsiness

Slowing the world slows you with it. After each Technique, roll a d6; on a 1 you lose your next turn. After an
Ignited Feat, roll a d6 at the start of each of your turns for the rest of the scene, losing the turn on a 1.

### Counter: Loud noise or sudden shock

A shock snaps everything back to proper speed. A thunderclap, a bell, a close explosion, or a hard hit on you
undoes any slow you're holding, and in a zone of constant din your Tricks and Techniques don't work.

### All in example

*The Held Breath.* Every chip, and the whole room stops — long enough for the party to walk through it, or for one
blow to land exactly where it should (core rules §6.7).

### Resonance examples (Core Rules §10.3.1)

| Calling | Idle lets them... |
|---|---|
| Anchor | Slow the charge so Bulwark meets it one foe at a time |
| Reachblade | Slow a parry just enough to be already past it |
| Rifter | Hold a spell mid-air and release it a round later |
| Flamekeeper | Slow a dying ally's bleeding until help arrives |
| Driftchaser | Slow a rockfall, a collapsing bridge or a closing tide |
| Silvertongue | Slow the moment a lie is examined |
| Kilnheart | Slow a swallowed mineral's burn so it lasts the fight |
| Riptide | Hold a wave standing up |
| Longshot | Slow the air in front of a shot so nothing deflects it |

---
## The d20 tables

Roll, or pick. Each type has a d20 table, filled as far as entries exist; the rest are open for new Sparks. A Spark
rolled from a table still needs the GM's nod for the campaign it's joining.

### Wildflux (d20)

| d20 | Spark | Attribute | Written |
|---|---|---|---|
| 1 | Soup | Lore | In full |
| 2 | Foulwind | Presence | In full |
| 3 | Null | Lore | In full |
| 4–20 | *(open)* | — | — |

### Skinfire (d20)

| d20 | Spark | Attribute | Written |
|---|---|---|---|
| 1 | Shrimpfist | Might | In full |
| 2 | Rebirth | Spirit | In full |
| 3 | Gnaw | Might | In full |
| 4–20 | *(open)* | — | — |

### Oddmark (d20)

| d20 | Spark | Attribute | Written |
|---|---|---|---|
| 1 | Threadweave | Grace | In full |
| 2 | Overdrive | Grace | In full |
| 3 | Idle | Wits | In full |
| 4–20 | *(open)* | — | — |

Rolling an open result means the Spark is yours to build with your GM *(design note: use Building a Spark, above)*.
Write it into the table when it's done.

---

## Budget check

Every Technique and Feat above, costed from the effect menu. This is a design-time check (see *Building a Spark*),
not something the app enforces or a player ever counts.

Each Spark's cost and counter set the modifier its Techniques get:

| Spark | Cost | Counter | Modifier | 1 Ember | 2 Ember | Feat |
|---|---|---|---|---|---|---|
| Threadweave | Heavy (+1) | Common (+1) | +2 | 5 | 7 | 10 |
| Soup | Heavy (+1) | Uncommon (+0) | +1 | 4 | 6 | 10 |
| Foulwind | Heavy (+1) | Common (+1) | +2 | 5 | 7 | 10 |
| Null | Brutal (+2) | Common (+1) | +3 | 6 | 8 | 10 |
| Rebirth | Brutal (+2) | Common (+1) | +3 | 6 | 8 | 10 |
| Shrimpfist | Light (+0) | Common (+1) | +1 | 4 | 6 | 10 |
| Overdrive | Heavy (+1) | Uncommon (+0) | +1 | 4 | 6 | 10 |
| Gnaw | Light (+0) | Rare (−1) | −1 | 2 | 4 | 10 |
| Idle | Heavy (+1) | Uncommon (+0) | +1 | 4 | 6 | 10 |

The highest-priced effect in each Spark, against its budget:

| Spark | Effect | Pieces | Points | Budget |
|---|---|---|---|---|
| Soup | Quench (2 Ember) | Near (0), Rooted (2), drop item (1) | 3 | 6 |
| Soup | Cauldron (Feat) | Far (1), every foe in zone (2), 3 damage dice (3), Rooted (2) | 8 | 10 |
| Foulwind | Miasma (2 Ember) | Zone (2), Blinded (2) | 4 | 7 |
| Foulwind | Rout (Feat) | Far (1), every foe in zone (2), Frightened (2), scene (2) | 7 | 10 |
| Null | Severance (2 Ember) | Near (0), severe: cut off from the Reach (4) | 4 | 8 |
| Null | Erasure (Feat) | Far (1), zone (2), severe: taken (4) | 7 | 10 |
| Rebirth | Flashover (2 Ember) | Zone (2), 2 damage dice (2), Blinded (2) | 6 | 8 |
| Rebirth | From the Ashes (Feat) | Near (0), every foe (2), 3 damage dice (3), self-raise (3) | 8 | 10 |
| Shrimpfist | Pistol Strike (2 Ember) | Reach (0), 3 damage dice (3), Plunder (1) | 4 | 6 |
| Shrimpfist | Thunderclap (Feat) | Far (1), every foe (2), 3 damage dice (3), Stunned (4) | 10 | 10 |
| Overdrive | Afterimage (2 Ember) | Self, Peril on attacks (1), pass through foes (1), any direction (1) | 3 | 6 |
| Overdrive | All at Once (Feat) | Near (0), every foe (2), 2 damage dice (2), one Test each (2) | 6 | 10 |
| Gnaw | Lockjaw (2 Ember) | Reach (0), 2 damage dice (2), Grabbed with escape (2) | 4 | 4 |
| Gnaw | Devour (Feat) | Reach (0), 4 damage dice (4), healing half (2), Plunder (1) | 7 | 10 |
| Idle | Lag (2 Ember) | Near (0), severe: Stunned (4) | 4 | 6 |
| Idle | The Slow Hour (Feat) | Far (1), severe: control tempo (4), scene (2) | 7 | 10 |

Every Technique and Feat above sits at or under budget. *Thunderclap* (10 of 10) and *Lockjaw* (4 of 4) sit exactly
on theirs, so they're the two to watch first in playtesting.

Tricks aren't costed here. Each is meant to be the 1 point its tier allows, but several buy a little more than that
in practice — Overdrive's *Redline* (+1 zone of Speed and no Wound Peril for a round) is nearer 2, and Shrimpfist's
*Carapace* shapes how you fight rather than pricing out cleanly. They're deliberately generous: a Kindled Spark is
all a level 1 hero has, and the playtest packet hands every pre-made hero exactly one. Price them properly once
playtesting says whether that generosity shows at the table.
