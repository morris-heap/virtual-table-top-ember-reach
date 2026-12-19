# Fissionbreak — Rules (v0.2 draft)

*A mech battle game, and the second GameSet ([object model](../docs/object-model/README.md)). Played from a Scenario,
not an Adventure. Everything here is provisional until it is playtested. These are Fissionbreak's own rules: the
[Emberreach rules](core-rules.md) don't apply to it, and it doesn't change them.*

## 1. The pitch

When the world's power grid split open, the only engines left running were the cores inside the **Frames**: walking
machines with an open reactor and one pilot to keep it calm. Crews fight over dams, salvage and fuel. The stronger you
run your core, the more you can do, and the closer you come to losing the machine.

**The one big choice:** every time you act, you decide how many Rods to pull. More Rods means more dice. Every 6 splits
into another die, and heats the core.

## 2. What you need

- A hex Map (1 hex = 1 space), d6s and a d10.
- Two or more **Sides**, each with one or more Players. There is no GM.
- A **Scenario** (§9), and a **Roster** of Frames for each Side, up to the Scenario's points.

## 3. A Frame

| Number | Means |
|---|---|
| **Rods** | Dice you roll each time you activate, with no risk |
| **Containment** | The most Flux you can hold safely |
| **Flux** | How unstable the core is. Starts at 0 and goes up and down in play |
| **Speed** | Hexes you may move for each die spent on Drive |
| **Guard** | The number an attack must reach to hit you |
| **Armor** | Taken off the damage of every hit, to a minimum of 1 |
| **Hull** | How much damage you can take. At 0 your Frame is wrecked and removed |
| **Facing** | One hexside is your front. The three front hexsides are your front arc, the other three your rear arc |

## 4. The round

1. **Order.** The Side with the lowest total Flux activates first. Roll off if tied.
2. **Activations.** Sides take turns, clockwise, activating **one** Frame each until every Frame has acted. If another
   Side has more Frames left to activate than you, you may pass.
3. **Cool.** Every Frame loses 1 Flux. Check the Scenario for points and for the end of the battle.

## 5. Activating a Frame

1. **Pull Rods.** Choose how many dice to roll: up to your Rods for free, or **overpull** up to 3 more. Each
   overpulled Rod gives you 1 Flux.
2. **Roll** that many d6. Each **6 splits**: gain 1 Flux and roll one more d6. That die can split too.
3. **Break check** if your Flux is now above your Containment (§7).
4. **Spend dice.** Assign your dice to Systems in any order, one die at a time. Unspent dice are lost.

| System | Die needed | Limit | Effect |
|---|---|---|---|
| **Drive** | any | twice | Move up to your Speed in hexes, then turn to face any way. You may turn without moving |
| **Fire** | the weapon's Charge or more | twice per weapon | Make one attack (§6) |
| **Lock** | 2+ | once per attack | Your next attack this activation gets +2 |
| **Brace** | 3+ | once | +2 Guard until your next activation |
| **Vent** | any | twice | Lose 2 Flux |

**Movement.** You can move through a friendly Frame but not an enemy one, and never end in an occupied hex. Entering a
`difficult` hex costs 2 hexes of movement. You can't enter an `impassable` hex. Edges that block movement stop you.

## 6. Attacking

Choose a target in your **front arc**, within Range, that you can see. Roll:

> **d10 + the weapon's Aim** vs the target's **Guard**

| Situation | Changes your roll by |
|---|---|
| You spent a die on Lock | +2 |
| You are in the target's rear arc | +2 |
| Target is farther than half the weapon's Range (round up) | −2 |
| Target has cover | −2 |

- **Hit** (equal or higher): deal the weapon's Damage minus the target's Armor, minimum 1.
- **Jolt** (higher than Guard by 5 or more): a hit, and the target gains 1 Flux.
- If an attack pushes the target's Flux above its Containment, it makes a Break check at once.

### 6.1 Weapons

| Weapon | Charge | Range | Aim | Damage | Special |
|---|---|---|---|---|---|
| **Rivet gun** | 2+ | 4 | +2 | 4 | |
| **Arc cutter** | 3+ | 1 | +3 | 7 | |
| **Slag mortar** | 4+ | 8 | +1 | 5 | Doesn't need to see the target. Ignores cover |
| **Neutron lamp** | 4+ | 5 | +3 | 2 | A hit also gives the target 2 Flux |
| **Rail lance** | 5+ | 10 | +2 | 8 | |

## 7. Break checks

When your Flux goes above your Containment, roll **d6 + the amount over**:

| Total | Result |
|---|---|
| 2–4 | **Scram.** The core shuts down. Set Flux to 0, lose your remaining dice, and skip your next activation |
| 5–6 | **Breach.** Lose 3 Hull (Armor doesn't help) and set Flux to half your Containment, rounded down |
| 7+ | **Meltdown.** Your Frame is wrecked. Every Frame within 2 hexes takes 4 damage (Armor applies) |

## 8. Frames

| Frame | Role | Points | Rods | Containment | Speed | Guard | Armor | Hull | Weapons |
|---|---|---|---|---|---|---|---|---|---|
| **Isotope** | Scout | 3 | 3 | 5 | 4 | 8 | 2 | 13 | Rivet gun, Neutron lamp |
| **Graphite** | Support | 4 | 4 | 7 | 2 | 7 | 2 | 18 | Slag mortar, Neutron lamp |
| **Cadmium** | Line | 5 | 4 | 6 | 3 | 7 | 2 | 16 | Rivet gun, Arc cutter |
| **Monolith** | Heavy | 8 | 5 | 8 | 2 | 6 | 3 | 22 | Rail lance, Arc cutter |

A **Roster** is any mix of Frames up to the Scenario's points. A 20-point Roster is about four Frames.

## 9. Scenarios

### 9.1 Hold the Spillway

- **Sides:** 2. **Points:** 20 each. **Map:** Small (30 × 30), a river crossed by two bridges. **Length:** 6 rounds.
- **Setup:** each Side deploys within 4 hexes of its own edge, on opposite edges.
- **Objective:** three control hexes: each bridge and the pump house. A Side holds one when it is the only Side with a
  Frame within 1 hex.
- **Points:** 1 for each control hex you hold in the Cool step, and 1 for each enemy Frame wrecked.
- **Ends:** after round 6, or when only one Side has Frames left. Most points wins. A tie is a draw.

### 9.2 Three-Way Salvage

- **Sides:** 3. **Points:** 15 each. **Map:** Small (30 × 30), a wrecked yard with scattered cover. **Length:** 6 rounds.
- **Setup:** each Side deploys within 3 hexes of its own corner. The fourth corner is empty. Place five salvage markers
  around the center, at least 3 hexes apart.
- **Objective:** spend any die while on a marker's hex to pick it up. A wrecked Frame drops what it carries in its hex.
- **Points:** 2 for each marker you carry when the battle ends, and 1 for each enemy Frame wrecked.
- **Ends:** after round 6, or when only one Side has Frames left. Most points wins. A tie is a draw.

## 10. The math

**Rolling.** Each die makes 1.2 dice on average once splits are counted, and 0.2 Flux. These are the chances of a Break
check on a single activation, with the average dice in brackets (200,000 simulated rolls each):

| Frame | Starting Flux | No overpull | +1 Rod | +2 Rods | +3 Rods |
|---|---|---|---|---|---|
| Isotope | 0 | 0% (3.6) | 1% (4.8) | 3% (6.0) | 14% (7.2) |
| Isotope | 3 | 4% | 20% | 60% | 100% |
| Graphite | 0 | 0% (4.8) | 0% (6.0) | 1% (7.2) | 2% (8.4) |
| Graphite | 3 | 1% | 3% | 14% | 39% |
| Cadmium | 0 | 0% (4.8) | 0% (6.0) | 2% (7.2) | 7% (8.4) |
| Cadmium | 3 | 2% | 10% | 33% | 72% |
| Monolith | 0 | 0% (6.0) | 0% (7.2) | 0% (8.4) | 1% (9.6) |
| Monolith | 3 | 0% | 2% | 7% | 23% |

**Break checks.** One over: Scram 50%, Breach 33%, Meltdown 17%. Two over: 33% each. Three over: 17%, 33%, 50%. Four or
more over: no Scram.

**Hitting.** No modifiers, against a Cadmium (Guard 7): Rivet gun and Rail lance 60%, Arc cutter and Neutron lamp 70%,
Slag mortar 50%. Against an Isotope (Guard 8), each is 10 points lower. Lock or a rear arc adds 20 points.

**Points.** Equal-points battles, 10,000 simulated each, every Frame overpulling by 1 when it is safe:

| Battle | First Side wins | Rounds |
|---|---|---|
| 3 Cadmium vs 5 Isotope (15) | 47% | 4.9 |
| 4 Cadmium vs 5 Graphite (20) | 51% | 4.9 |
| 8 Cadmium vs 5 Monolith (40) | 51% | 3.5 |
| 4 Graphite vs 2 Monolith (16) | 64% | 4.6 |
| 8 Isotope vs 3 Monolith (24) | 48% | 5.9 |
| 4 Isotope vs 3 Graphite (12) | 51% | 7.1 |

**Overpulling.** Three Cadmium against three that overpull by 1: never overpulling wins 39%, +2 whenever it is safe wins
43%, and +3 wins 43%. A little is right, and always or never is wrong.

**What the simulation leaves out:** range, movement, facing, cover, deploying, objectives, Meltdown damage to nearby
Frames, and real decisions. One die always goes to Drive, and every Frame is in range. It overrates short-range weapons
and underrates speed, so treat the points as a starting place for playtests.

## 11. Map types

What a Fissionbreak Map is made of. Movement is in §5, cover and sight in §6.

**Ground**

| Type | Effect |
|---|---|
| Concrete, Dirt, Scrub, Asphalt | None |
| Mud, Rubble, Shallow water | `difficult` |
| Crater | `difficult`, and gives cover |
| Deep water, Chasm | `impassable` |
| Bedrock | `impassable`, and blocks sight |

**Areas and buildings**

| Type | Effect |
|---|---|
| Compound, Yard, District | None. A named area |
| Factory, Refinery, Depot, Pump house, Power plant | **Solid:** `impassable`, and blocks sight. Fight around it, or fire over it with a weapon that doesn't need to see its target |

**Routes and crossings**

| Type | Effect |
|---|---|
| Road, Rail line | None |
| Pipeline | `difficult` |
| River | `impassable`. Cross it by a Bridge or a Ford |
| Bridge | You cross whatever is `impassable` beneath it |
| Ford | As a Bridge, but `difficult` |
| Wall | Its edge blocks movement and sight |
| Fence | Its edge blocks movement |
| Gate | Its edge blocks movement while it is shut |
| Gap | A way through a Wall or a Fence |

**Objects**

| Type | Effect |
|---|---|
| Barricade, Wreck, Vehicle wreck | Gives cover |
| Container, Cooling tower, Tank | `impassable`, and blocks sight |
| Pylon | `impassable` |
| Control marker, Salvage marker | None. A Scenario says what they do (§9) |

**Units:** a **Frame** (§8) and a **Vehicle**. Vehicles have no numbers yet (open question 8).

## Open questions

1. Graphite beats Monolith 64% of the time at close quarters. Is that a fair counter, or should Monolith get 23 Hull?
2. Should pilots be their own PropertyTable, with a skill that changes Aim or Containment?
3. Should a Scenario let a Side bring in reserves, or is a fixed Roster enough?
4. Is turning for free after a Drive too generous for heavy Frames?
5. Who scores a Frame that its own Meltdown wrecks? With three Sides, who scores a Frame nobody attacked last?
6. Run a trademark search on "Fissionbreak" before any public release, as for Emberreach.
7. The app's table engine (VTTER-133) reproduces §10's rolling, Break check and hitting numbers, but not all of its
   battles. With the rules as written, the Neutron lamp's +2 Flux on a hit lets 8 Isotope beat 3 Monolith about 98% of
   the time (§10 says 48%; with no Flux from the lamp, about 20%), and overpulling by 2 or 3 beats overpulling by 1
   (§10 says it loses). Is the lamp too strong, or did §10's simulation leave something out? `npm run sim` in `app/`
   reruns §10 and says which choices its policy makes.
8. What are a Vehicle's numbers, and does it activate like a Frame? Until that is written, a Scenario says what each one does.
