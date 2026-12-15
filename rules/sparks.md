# Emberreach — Spark Catalogue (v0.4)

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
| | Every foe in one zone, or a line out to Far | 2 |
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

Conditions that a target can escape with a Test (like Bind's escape DC) cost no extra.

### Budgets by tier

| Tier | Budget | Rules |
|---|---|---|
| **Trick** | 1 point | No damage. At will. Fast action, or Action if it attacks or harms |
| **Technique, 1 Ember** | 3 points | |
| **Technique, 2 Ember** | 5 points | |
| **Technique, 3 Ember** | 7 points | |
| **Ignited Feat** | 10 points | May also use one **world-scale** effect off the menu (a ship, a battlefield, a mountain), with GM approval |

A Spark should have **2–3 Tricks**, **3–5 Techniques** and **one Ignited Feat** with 2–3 options.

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

## Provisional Sparks

These Sparks are named and summarized but not yet written in full. Until they are, play them as
text-only: the GM rules on each use from the summary, using Threadweave and the budget above as a guide.

| Spark | Type | Attribute | Kindled | Burning | Ignited | Cost | Counter |
|---|---|---|---|---|---|---|---|
| Soup | Wildflux | Lore | Turn small things you touch into soup | Bigger things, at Near; your soup can heal | Turn a wall or a ship's hull to soup, and solidify soup into anything | Always hungry: Peril on Tests while your Supply die is below d8 | Salt |
| Foulwind | Wildflux | Presence | A stench that clears a room; foes gag | Shape the cloud into cover, or blast out of it to leap | A gust that fills sails in a dead calm, or a cloud that stops an army | Everyone smells you: after a Technique, Peril on Presence Tests and you can't Hide for the scene | Strong wind or rain |
| Shrimpfist | Skinfire | Might | Arms become armored claws that crack stone | Punches send shockwaves to Near | One punch splits a ship; see colors no one else can, maybe other Embers | Hands crack: take 1d4 Grit after each Technique | Cold |
| Rebirth | Skinfire | Spirit | Flames pour from your wounds and slowly heal you or an ally | Fiery wings for short flights; rise again once per adventure | Become a phoenix: death bursts into a blaze that burns foes and brings you back | Each rebirth changes you, such as losing a memory | Water, or no fire to rise from |
| Overdrive | Oddmark | Grace | A surge when hurt: faster, ignoring pain for a round | The lower your Grit, the stronger you hit | Fight on at 0 Grit for a few rounds | You crash afterward and lose your next Action | Sedatives, sleep, calming poisons |
| Gnaw | Skinfire | Might | Chew through wood in seconds; eat wood to heal a little | Chew bone and soft metal; raise barricades fast | Chew through anything; dam a river or a sky current | Teeth keep growing: Peril on Presence Tests until you've gnawed something today | Ironwood or chew-proofed materials |
| Null | Wildflux | Lore | Hide small things in a pocket of void | Step through the void to Near; swallow arrows and spells | Open a rift that erases what falls in; briefly cut someone off from the Reach | The void takes your warmth or your voice for the scene | Bright, holy light |
| Idle | Oddmark | Wits | Slow anything you touch, as if in honey | Slow a whole zone: arrows drift, falling allies float | Nearly stop time in a zone | Drowsiness: after a Technique, roll a d6; on a 1 you lose your next turn | Loud noise or sudden shock |
