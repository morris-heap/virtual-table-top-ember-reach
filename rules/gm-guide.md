# Emberreach — GM Guide (v0.6)

## 1. The GM's job

- **Describe** the world, **play** the people and monsters in it, and **call for Tests**
  only when failure would matter.
- **In combat you roll only initiative** (core rules §6.1). Foes have fixed numbers. Heroes roll against them.
  Spend your attention on narration and on your **Dread** pool instead.
- **Complications, not dead ends.** When a hero succeeds at a cost or fails, change the situation:
  an alarm, a broken tool, a new threat, a hard choice.

### 1.1 Complication ideas

Lose time · lose gear · make noise · split the party · reveal the wrong thing ·
make an enemy · hurt yourself (1d6) · give the GM 1 Dread · a foe appears · the ground gives way

---

## 2. Foe stat blocks

Foes use a small, fixed block. **There are no foe dice:** their numbers are DCs the heroes roll against.

```
NAME  (Tier: Minion / Standard / Elite / Boss)
Defense  X   (heroes roll to hit vs this)
Grit     X   (Minions: drop on any hit)
Attack DC X  (heroes dodge vs this) — Damage X
Will DC  X   (only if it has mental attacks; heroes roll Will vs this)
Resolve  X   (spells that target Resolve roll vs this; if not listed, use Defense)
Moves    X zones
Attributes  Might, Grace, Wits, Lore, Spirit, Presence (Wits sets initiative)
Traits   passive abilities
Dread    abilities that cost the GM's Dread
```

**A foe that becomes an ally** (core rules §6.10) keeps its block. The player it is attached to rolls for it, with
each DC as a bonus of DC − 10, and it acts on that hero's turn. Its Dread abilities don't work while it's an ally.

### 2.1 Tiers

| Tier | Grit | Notes |
|---|---|---|
| **Minion** | 1 hit | Act in groups of 3–6 as a single **swarm** that makes one attack per round |
| **Standard** | 8–20 | One attack per round |
| **Elite** | 25–45 | Two attacks per round, or one attack plus a Dread ability |
| **Boss** | 60+ | One turn for every two heroes, rounded up (core rules §6.1); 3 Dread adds one at the end of the round (§6.8). New phase at half Grit, at once and without using a turn |

**Attributes.** A foe's highest Attribute depends on its tier: **Minion +1, Standard +2, Elite +3, Boss +4**. Its
lowest is −1. An NPC uses the Standard cap. A foe with none listed uses 0 *(the other sample foes' Attributes are
still to be written)*.

### 2.2 Numbers by level (guideline)

| Party level | Foe Defense | Attack DC | Standard damage |
|---|---|---|---|
| 1–2 | 11–12 | 12 | 4–6 |
| 3–4 | 13 | 13 | 6–8 |
| 5–6 | 14 | 14 | 8–11 |
| 7–8 | 15 | 15 | 11–14 |
| 9–10 | 16 | 16 | 14–18 |

---

## 3. Sample foes

**Ash Rat Swarm** (Minion swarm ×5)
Defense 10 · Grit 1 each · Attack DC 11, 3 damage (one attack per swarm) · Moves 2
*Attributes:* Might −1 · Grace +1 · Wits +1 · Lore −1 · Spirit 0 · Presence −1
*Traits:* each rat that drops lowers the swarm's damage by 1.

**Cinder Goblin** (Standard)
Defense 12 · Grit 9 · Attack DC 12, 5 damage (spear) · Moves 2
*Attributes:* Might 0 · Grace +2 · Wits +1 · Lore −1 · Spirit −1 · Presence 0
*Traits:* **Skulk.** Gains Hidden when in darkness.
*Dread (1):* **Fire Pot.** Throws a pot at a zone. Every hero there dodges vs DC 12 or starts **Aflame**.

**Hollow Sentry** (Standard, broken automaton)
Defense 14 · Grit 14 · Attack DC 12, 6 damage · Moves 1
*Attributes:* Might +2 · Grace −1 · Wits 0 · Lore 0 · Spirit +1 · Presence −1
*Traits:* immune to poison and fear. Takes double damage from Shatter and other thunder effects.

**Reach Wolf** (Standard)
Defense 12 · Grit 10 · Attack DC 12, 5 damage · Moves 3
*Traits:* **Pack.** +2 damage if another wolf is next to the target.
*Dread (1):* **Drag Down.** A hit knocks the target prone.

**Smoke Wraith** (Standard, undead)
Defense 13 · Grit 12 · Attack DC 13, 5 cold damage · Will DC 12 · Moves 2, flies
*Traits:* takes half damage from non-magic weapons.
*Dread (1):* **Dread Wail.** Every hero in Near range rolls Will vs Will DC 12 or becomes Frightened.

**Bandit Captain** (Elite)
Defense 14 · Grit 30 · Attack DC 13, 7 damage ×2 · Moves 2
*Traits:* **Commander.** Allied bandits get +1 damage.
*Dread (2):* **Parry.** Cancel one hit against the captain.

**Ember Drake** (Elite)
Defense 14 · Grit 40 · Attack DC 14, 8 bite + 4 burning · Moves 2, flies
*Traits:* immune to fire.
*Dread (2):* **Flame Breath.** Line attack. Dodge vs DC 14 or take 12 fire damage (half on a success at a cost).

**The Soot King** (Boss, level 1–2 party)
Defense 14 · Grit 70 · Attack DC 13, 8 damage · Will DC 13 · Moves 2
*Attributes:* Might +3 · Grace +1 · Wits +2 · Lore +1 · Spirit +4 · Presence +3
*Traits:* **Two Strikes.** On each of his turns he can Move and attack **twice**, including a turn bought with Dread.
**Ash Crown.** Below 35 Grit, the room fills with smoke. Every hero is Blinded beyond Reach unless they
can see in darkness (a Stoneborn, or a Wildkin with night eyes).
*Dread (1):* **Summon Soot.** Call 3 Ash Rats. *(2):* **Smother.** Grab a hero (escape DC 13).
That hero takes 6 damage at the start of each round.

---

## 4. Building encounters

Budget **threat points** equal to **2 × number of heroes**, adjusted by difficulty:

| Foe | Cost |
|---|---|
| Minion swarm (3–6) | 1 |
| Standard | 1 |
| Elite | 3 |
| Boss | 2 × number of heroes (the boss is the whole encounter) |

- **Easy:** budget × 0.5 · **Standard:** × 1 · **Hard:** × 1.5 · **Deadly:** × 2
- Add terrain (a burning bridge, a collapsing floor, a lever) to most fights. Give heroes things to *do*.
- **Allies** (core rules §6.10) don't change the budget, so they make a fight easier: they are the heroes' reward.
  To keep a fight as hard, add each ally's threat cost to the budget.

---

## 5. Starter one-shot: *The Soot King's Hearth* (level 1, 3–4 hours)

*Ready to run under these rules in the [v0.29 playtest packet](../playtest/v0.29/soot-kings-hearth.md). Change both
together. The app's [built-in copy](../data/adventures/soot-kings-hearth.json) and the
[older packet](../playtest/soot-kings-hearth.md) still tell the v0.9 version.*

**Hook:** The village of **Brindlecross** sits on a small island whose **heart**, a crystal deep under the village
shrine, warms the whole valley. Three nights ago the heart began to go cold, and the island has started to shudder
and drift. Soot-black rats now pour out of the old vent under the shrine. The elder offers 50 silver each, plus the
hearth-blessing: everyone who helps gets a free long rest in town forever.

| NPC | Might | Grace | Wits | Lore | Spirit | Presence |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Elder Maren | −1 | 0 | +1 | +1 | +2 | +1 |
| Oswin | −1 | 0 | 0 | +2 | −1 | 0 |
| The children | −1 | +1 | +1 | −1 | 0 | −1 |

### Scene 1: The cold village (social / investigation)
- Talk to the **elder Maren** (Friendly), the **shrine-keeper Oswin** (Wary, he's hiding something),
  and **children** who saw "a crown of smoke."
- **Oswin's secret:** he chipped a sliver off the heart to sell. A shard of a heart is a **Tether**, and worth a
  fortune. A DC 12 Insight Test spots the lie, and a Persuade or Intimidate Test gets a confession. This gives a
  Plunder later: the sliver can *rekindle* the heart.

### Scene 2: The vent (exploration)
- Descend 30 m. Group **Athletics** Test (DC 12) to climb down. Anyone who fails takes 1d6.
- **Encounter:** 2 Ash Rat swarms + 1 Cinder Goblin. Easy.

### Scene 3: The brass corridor (puzzle / trap)
- A **Hollow Sentry** guards a door, dormant. A DC 14 Craft or Arcana Test can deactivate it.
  Failure wakes it.
- A **steam vent trap** fills the hall: DC 12 Notice to spot it, dodge vs DC 12 or take 2d6.

### Scene 4: The goblin camp (choice)
- 4 Cinder Goblins serve the Soot King out of fear. Talking them over (Wary → Friendly) can turn
  them into allies or guides. Fighting them is a Hard encounter.
- **As allies** (core rules §6.10): each hero can take one goblin into the Soot King's fight. It acts on that hero's
  turn, attacking at d20 + 2 and dodging at d20 + 2, and flees at 0 Grit. Any goblins left over guide the heroes
  down to the heart.

### Scene 5: The Soot King's Hearth (boss)
- A huge cavern with the island's heart in the center, nearly dark. The **Soot King**, a smoke elemental crowned
  with ash, is feeding on the heart's last warmth.
- **Terrain:** soot pits (Difficult terrain: entering one costs 2 zones of Speed, core rules §6.3), chains overhead
  (Athletics to swing across zones), and the heart itself.
- **Twist:** any hero can spend their Action touching the heart and making a **Spirit Test (DC 14)**.
  Each success deals 10 radiant damage to the Soot King. With Oswin's sliver, the Test gets a Plunder.
- **Victory:** the heart rekindles. Everyone levels up to 2 and gets a reward
  (a +1 weapon or an *Ember Charm*: once per session, recover 1 Ember).

### Follow-up hooks
- Who taught a smoke elemental to feed on island hearts? A soot-stained letter in the King's hoard is signed
  **"the Ashen Choir."**
- Oswin's buyer is still in the city of **Lanthorn**, waiting for a Tether.
