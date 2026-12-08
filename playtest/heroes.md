# Emberreach — Ready-to-Play Heroes (rules v0.9)

Seven level 1 heroes, one for each Calling. Print one page per player. Everything your hero can do is on the page;
the [quickstart](quickstart.md) explains the rolls.

**On every page:**

- **To hit** is your whole bonus: roll d20 and add it. **Dodge** and **Will** are added to your dodge and Will rolls.
- **Ember** fuels spells and talents, and it's back in full after a long rest (half after a short one). If you're
  short, you can still pay: take **1 Wound** for each missing Ember (**Guttering**).
- **Speed** is 2 zones a Move. Your **Supply die** starts at d8. Each hero carries a backpack, bedroll, rope and
  torches, and has **20 silver**.
- Every Skill not listed is rank 0: you can still try, with just your Attribute.

These heroes are also in [data/pregens.json](../data/pregens.json); change both together.

---

## Bram Ashguard — Anchor

*Stoneborn Anchor · Convoy marine · level 1.* A squat, grey-skinned shield-bearer who has walked a hundred caravans
through the Reach and lost nobody yet.

> **Oath:** I will stand between Brindlecross and whatever climbs out of the dark.

| Might | Grace | Wits | Lore | Spirit | Presence |
|:---:|:---:|:---:|:---:|:---:|:---:|
| +4 | +1 | +1 | −1 | +2 | 0 |

| Grit | Ember | Dodge | Will | Speed | Wound slots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 21 | 4 | +5 | +2 | 2 | 4 |

*The math:* Grit 12 + Might 4 + 5 a level = 21 · Ember 2 + Spirit 2 = 4 · Dodge Grace 1 + plate 3 + shield 1 = 5 ·
Will = Spirit 2 · Stoneborn get a fourth Wound slot.

**Skills:** Melee 2, Athletics 2, Survival 1, Intimidate 1, Notice 1

| Attack | To hit | Damage | Notes |
|---|:---:|:---:|---|
| Sword | +6 | d8 + 4 | Versatile, one-handed with your shield |

- **Signature: Bulwark** (Reaction). When an ally within reach is attacked, you take the hit instead and roll your
  own dodge with a Plunder.
- **Taunt** (Action, 1 Ember). One foe must target you on its next turn or take a Peril on every attack.
- **Shield Wall.** Allies adjacent to you get +1 Dodge.
- **Bedrock** (Stoneborn). Once per scene, ignore being knocked prone, pushed or grabbed. You can see in darkness as
  if in dim light.

**Gear:** sword, shield, plate armor. Plate gives a **Peril on Stealth**, and on Athletics to climb or swim.
**Contact:** a Tether merchant who trusts you (Convoy marine).

*Playing Bram:* stand in front. Bulwark and Taunt pull attacks off the heroes with less Grit, and Shield Wall makes
everyone next to you harder to hit.

---

## Vesh Quickcinder — Reachblade

*Wildkin (fox) Reachblade · Node-war deserter · level 1.* A red-furred duelist who walked away from a war, and hasn't stopped
looking over one shoulder since.

> **Oath:** I will make my old captain answer for the village we left to burn.

| Might | Grace | Wits | Lore | Spirit | Presence |
|:---:|:---:|:---:|:---:|:---:|:---:|
| +1 | +4 | +2 | −1 | 0 | +1 |

| Grit | Ember | Dodge | Will | Speed | Wound slots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 15 | 6 | +5 | 0 | 2 | 3 |

*The math:* Grit 10 + Might 1 + 4 a level = 15 · Ember 2 + Grace 4 = 6 · Dodge Grace 4 + leather 1 = 5 · Will =
Spirit 0.

**Skills:** Melee 3, Athletics 2, Stealth 1, Notice 1

| Attack | To hit | Damage | Notes |
|---|:---:|:---:|---|
| Twin short swords | +7 | d6 + 4 | Light. Twin Fang: roll two d6, keep the higher. Throwable (Near) |

- **Signature: Flurry.** When you hit with a Strong success, make one extra attack right away.
- **Twin Fang.** Fighting with two light weapons, roll both damage dice and keep the higher.
- **Riposte.** When you dodge an attack with a Strong success, deal your weapon die in damage.
- **Instinct** (Wildkin). You can never be surprised. Beast perk: **keen nose**.

**Gear:** two short swords, leather armor. **Contact:** an old squad-mate, still fighting for the node (Node-war deserter).

*Playing Vesh:* against Defense 12 you need a 5 to hit, and a 10 for the Strong success that sets off Flurry.
Spend Heat on Plunders to fish for more of them.

---

## Tally Brasswick — Rifter

*Hollowborn Rifter · Reach scholar · level 1.* A Forge-built automaton who woke up with a soul and a library card,
and treats the Forge's raw physics as a puzzle to solve.

> **Oath:** I will learn which Forge-smith built me, and why.

| Might | Grace | Wits | Lore | Spirit | Presence |
|:---:|:---:|:---:|:---:|:---:|:---:|
| −1 | +1 | +2 | +4 | +1 | 0 |

| Grit | Ember | Dodge | Will | Speed | Wound slots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 10 | 8 | +1 | +1 | 2 | 3 |

*The math:* Grit 8 + Might −1 + 3 a level = 10 · Ember 4 + Lore 4 = 8 · Dodge Grace 1, no armor · Will = Spirit 1.

**Skills:** Spellcraft 2, Arcana 2, History 1, Notice 1, Craft 1

| Attack | To hit | Damage | Notes |
|---|:---:|:---:|---|
| Ember Bolt | +6 | 1d10 fire | Spell, 0 Ember, range Far |
| Dagger | +1 | d6 + 1 | Light. Throwable (Near) |

**Spells** (cast with d20 + Lore + Spellcraft, **+6**; casting is your Action)

| Spell | Ember | Target / DC | Effect |
|---|:---:|---|---|
| Ember Bolt | 0 | 1 foe, Defense | 1d10 fire damage, range far |
| Shatter | 1 | 1 zone, Defense | 2d6 thunder damage to all, objects crack |
| Binding Glyph | 1 | 1 foe, Resolve | Target cannot move until it passes DC 12 at the end of its turn |

- **Signature: Arcane Casting.** You cast Arcane spells with Lore.
- **Ember Shield** (Reaction, 1 Ember). +3 Dodge against one attack.
- **Familiar.** A moth of living ember scouts, carries, and can deliver touch spells.
- **Unliving** (Hollowborn). You don't eat, sleep or breathe, and you're immune to poison and disease. Healing magic
  heals you for half, but a Craft Test during a rest repairs you fully.

**Gear:** a brass orb (your focus), dagger, a spellbook, ink. **Contact:** a rival scholar with a competing theory of the Reach (Reach scholar).

*Playing Tally:* stay at Far and cast Ember Bolt. Save Shatter for a crowd, or for anything made of metal: some
automatons take double damage from thunder.

---

## Tamsin Hale — Flamekeeper

*Emberkin Flamekeeper · Flamekeeper foundling · level 1.* Raised on the steps of a Flamekeeper temple, with glowing veins
and warm hands that the sick queue up for.

> **Oath:** I will see a Flamekeeper flame lit in every hearth of the Reach.

| Might | Grace | Wits | Lore | Spirit | Presence |
|:---:|:---:|:---:|:---:|:---:|:---:|
| +2 | 0 | +1 | −1 | +4 | +1 |

| Grit | Ember | Dodge | Will | Speed | Wound slots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 15 | 8 | +3 | +4 | 2 | 3 |

*The math:* Grit 9 + Might 2 + 4 a level = 15 · Ember 4 + Spirit 4 = 8 · Dodge Grace 0 + chain 2 + shield 1 = 3 ·
Will = Spirit 4.

**Skills:** Spellcraft 2, Medicine 2, Insight 1, Melee 1, Persuade 1

| Attack | To hit | Damage | Notes |
|---|:---:|:---:|---|
| Mace | +3 | d8 + 2, +1d4 fire | Versatile, one-handed with your shield. Searing Faith adds the fire |
| Radiant Lash | +6 | 1d8 radiant | Spell, 0 Ember. Soulless foes take a Peril next turn |

**Spells** (cast with d20 + Spirit + Spellcraft, **+6**; casting is your Action)

| Spell | Ember | Target / DC | Effect |
|---|:---:|---|---|
| Mend Wounds | 1 | Ally in reach, auto | Heal 2d6 + Spirit Grit |
| Radiant Lash | 0 | 1 foe, Defense | 1d8 radiant damage. Soulless foes take a Peril next turn |
| Bless | 1 | Allies in zone | Plunder on their next Test |

- **Signature: Divine Casting.** You cast Divine spells with Spirit, and you always know Mend Wounds.
- **Searing Faith.** Your melee hits deal +1d4 fire damage.
- **Last Rites** (Reaction, 2 Ember). An ally about to be taken Down stays at 1 Grit instead.
- **Inner Flame** (Emberkin). Halve fire and cold damage. Once per rest, shed light 10 m around you or ignite
  something you touch.

**Gear:** mace, shield, chain armor (a **Peril on Stealth**), a holy symbol, bandages (3 uses: +1d6 Grit, a Fast
action). **Contact:** a Flamekeeper priest (Flamekeeper foundling).

*Playing Tamsin:* Mend Wounds gets a Downed hero back up. With Spirit +4 you are the party's best hand on any
Spirit Test, including the one at the end of this adventure.

---

## Corrin Thistlewhit — Driftchaser

*Wildkin (owl) Driftchaser · Drift-farmer · level 1.* A soft-spoken hunter with huge amber eyes, who reads the wind
before the weather and never misses supper.

> **Oath:** I will find what drove the Reach wolves out of the high woods.

| Might | Grace | Wits | Lore | Spirit | Presence |
|:---:|:---:|:---:|:---:|:---:|:---:|
| +1 | +3 | +3 | −1 | +1 | 0 |

| Grit | Ember | Dodge | Will | Speed | Wound slots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 14 | 5 | +4 | +1 | 2 | 3 |

*The math:* Grit 9 + Might 1 + 4 a level = 14 · Ember 2 + Wits 3 = 5 · Dodge Grace 3 + leather 1 = 4 · Will =
Spirit 1.

**Skills:** Ranged 2, Survival 1, Nature 1, Athletics 1, Notice 1, Stealth 1

| Attack | To hit | Damage | Notes |
|---|:---:|:---:|---|
| Bow | +5 | d8 + 3 | Range Far, 20 arrows |
| Hunting knife | +3 | d6 + 3 | Light. Throwable (Near) |

- **Signature: Quarry.** Mark one foe per scene. You get a Plunder on every Test against it, and always know where it is.
- **Volley** (Action, 1 Ember). Attack every foe in one zone with a single roll.
- **Pinning Shot.** When you hit, the target's Speed drops to 0 until its next turn.
- **Instinct** (Wildkin). You can never be surprised. Beast perk: **night eyes**, so you can see in darkness.

**Gear:** bow and 20 arrows, hunting knife, leather armor, a snare kit. **Contact:** your home island's elder, if you can find the island
again (Drift-farmer).

*Playing Corrin:* mark the biggest foe as your Quarry, then shoot from Far with a Plunder on every shot. Volley clears a
zone full of rats.

---

## Lark Penhallow — Silvertongue

*Human Silvertongue · Harbor busker · level 1.* A grinning busker with a quick blade and quicker lies, who can
talk a goblin out of its own spear.

> **Oath:** I will win back the song a Lanthorn lordling stole from my mother.

| Might | Grace | Wits | Lore | Spirit | Presence |
|:---:|:---:|:---:|:---:|:---:|:---:|
| −1 | +2 | +1 | +1 | 0 | +4 |

| Grit | Ember | Dodge | Will | Speed | Wound slots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 10 | 7 | +3 | 0 | 2 | 3 |

*The math:* Grit 8 + Might −1 + 3 a level = 10 · Ember 3 + Presence 4 = 7 · Dodge Grace 2 + leather 1 = 3 · Will =
Spirit 0.

**Skills:** Persuade 3, Deceive 1, Stealth 1, Perform 1, Sleight 1, Insight 1, Melee 1

| Attack | To hit | Damage | Notes |
|---|:---:|:---:|---|
| Rapier | +3 | d6 + 2 | Light. Opening: +2d6 once a round |

- **Signature: Opening.** Once per round, when you hit a foe that an ally is next to, or one that hasn't acted yet,
  add +2d6 damage.
- **Inspire** (Reaction, 1 Ember). Give an ally a Plunder on any Test.
- **Silver Song** (Fast action, 2 Ember). All allies in your zone recover 1d6 Grit.
- **Mockery** (Action, 1 Ember). One foe takes a Peril on its next attack and must target you.
- **Adaptable** (Human). You got +1 Presence, an extra skill rank and an extra talent.

**Gear:** rapier, leather armor, a disguise kit, lockpicks, 1 vial of poison (+1d6 on one hit, a Fast action to
apply). **Contact:** a gossip who hears every sailor's tale (Harbor busker).

*Playing Lark:* talking is your fight. Persuade at +7 can turn a Wary foe Friendly, and a Friendly foe fights on
your side. In a fight, stab whatever your friends are already next to.

---

## Odda Flintmaw — Kilnheart

*Human Kilnheart · Scar-miner · level 1.* A broad, soot-smudged scavenger who chews rocks from the old Forge
ruins and fires them in her gut.

> **Oath:** I will taste a Deep mineral no Kilnheart has named.

| Might | Grace | Wits | Lore | Spirit | Presence |
|:---:|:---:|:---:|:---:|:---:|:---:|
| +4 | +2 | +1 | −1 | +1 | 0 |

| Grit | Ember | Dodge | Will | Speed | Wound slots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 17 | 6 | +3 | +1 | 2 | 3 |

*The math:* Grit 9 + Might 4 + 4 a level = 17 · Ember 2 + Might 4 = 6 · Dodge Grace 2 + leather 1 = 3 · Will =
Spirit 1.

**Skills:** Melee 3, Craft 2, Notice 1, Athletics 1, Survival 1

| Attack | To hit | Damage | Notes |
|---|:---:|:---:|---|
| Axe, two-handed | +7 | d10 + 4 | Versatile. Sulfur adds +1d4 fire; Flashpoint adds +2d6 |

**Minerals** (Crucible: once on your turn, pay 1 Ember and swallow one; it lasts until the scene ends)

| Mineral | Vein | Hot / Cold | Power |
|---|---|:---:|---|
| Sulfur | Blood | Hot | Your weapon hits deal +1d4 fire damage |
| Rootstone | Stride | Cold | You can't be knocked Prone, pushed or Grabbed |
| Marrowsalt | Marrow | Hot | Instantly recover 1d8 + Might Grit. You never hold it |

- **Signature: Crucible.** Once on your turn, without using your Action, pay 1 Ember and swallow a mineral you
  know. You hold one at a time, and a new one replaces it.
- **Twin Draught.** Hold two minerals at once, but never both minerals of one Vein.
- **Flashpoint.** End a held mineral to add +2d6 damage to a hit.
- **Tempered Gut.** Immune to poison. Plunder on Tests against disease.
- **Adaptable** (Human). You got +1 Might, an extra skill rank and an extra talent.

**Gear:** axe, leather armor, a mineral pouch, a mortar and pestle. **Contact:** a fence in the Scar Market who buys strange stones, no
questions asked (Scar-miner).

*Playing Odda:* Crucible works once a turn, so swallow Sulfur on your first turn of a big fight and Rootstone on your
second (1 Ember each), and hold both. Nothing can grab you while Rootstone holds. Marrowsalt is your emergency heal.
