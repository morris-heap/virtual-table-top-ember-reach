# 2026-12-23 — The eight provisional Sparks written in full, Reaction Tricks, and Spark Proficiency

## Decision

**1. The eight provisional Sparks are written in full.** Soup, Foulwind, Null, Rebirth, Shrimpfist, Overdrive, Gnaw
and Idle each get a full catalogue entry in [rules/sparks.md](../../rules/sparks.md): type, Attribute, 2 Tricks,
5 Techniques, an Ignited Feat with 3 options, cost, counter, an All in example and a Resonance table for all nine
Callings. Threadweave is unchanged.

**2. Each Spark's shipped Kindled Trick is kept word for word.** The nine pre-made playtest heroes each carry one
Trick, printed in `data/gamesets/emberreach/premade.json` and [playtest/v0.32/heroes.md](../../playtest/v0.32/heroes.md).
Those texts are now each Spark's first Trick, unaltered, and the second Trick is new. No pre-made character, GameSet
version or published patch changes.

**3. A Trick may be a Reaction.** Core rules §10.3 now reads "Your Fast action or your Reaction" for the Trick tier.
A Reaction Trick answers something another creature does, uses your one Reaction for the round (§6.2, shared with
talents, readied actions and Bulwark), costs no extra budget points, and never attacks or harms a foe — that would
cost your Action instead.

**4. Proficiency applies to Spark Tests.** Level 5 now grants "+1 to all attack, spell and Spark Tests". §10.3 says
so beside the Spark Test formula.

**5. The point budget is a design-time check.** The catalogue says plainly that nothing in the app enforces it: the
VTT may total an effect's pieces for review, but never refuses a Spark for going over, and no player counts points
at the table.

## Why

**The Sparks were already in players' hands.** All eight are on the pre-made heroes with an Attribute, a Spark Test
bonus and one Trick, but the catalogue only summarised them in a table and told the GM to rule on each use. That put
the GM in the position of inventing a Technique mid-scene. Writing them out closes the gap between what the packet
hands a player and what the rules support.

**Reactions were already in the catalogue in two places.** Threadweave's *Lifeline* is written `(Reaction)`, and the
effect menu prices "+3 Dodge against one attack (Reaction)" at 1 point — exactly a Trick's budget. Only §10.3's tier
table said Fast action only. Allowing Reaction Tricks makes the rules agree with the content that already shipped,
and no existing text needed rewriting. Pricing a Reaction higher would have put *Lifeline* over a Trick's budget.

**Proficiency reads as a spell bonus already.** §10.3 says Spark attacks target Defense or Resolve "like spells
(§5.1)". Excluding Sparks would have made a Spark-focused character fall behind at level 5 for no stated reason, and
would have made the "like spells" wording misleading. Spark stage and Proficiency are different tracks — stage
rewards the Spark growing, Proficiency rewards the character levelling — so they stack as attack and spell bonuses
already do.

**The budget needed saying out loud.** It reads like a rule because it is a table of points. It is a check we run
while writing, and a GM runs while homebrewing; the app storing effect pieces (VTTER-186) must not be read as the
app policing them.

## Numbers

Each Spark's Techniques take a modifier from its cost and counter: Gnaw −1 (light cost, rare counter), Shrimpfist +0,
Soup and Overdrive +1, Threadweave, Foulwind and Idle +2, Null and Rebirth +3 (brutal cost, common counter). Every
Technique and Feat is costed against its budget in the catalogue's *Budget check*. All sit at or under budget;
Shrimpfist's *Thunderclap* (10 of 10) and Gnaw's *Lockjaw* (4 of 4) sit exactly on theirs and are the first two to
watch in playtesting.

## Affects

- [rules/core-rules.md](../../rules/core-rules.md) — §9 advancement table, §10.3 Spark Tests and the tier table.
  Bumped to v0.39.
- [rules/sparks.md](../../rules/sparks.md) — eight full entries replace the provisional table; the Trick budget row,
  a Reaction note, the design-time-check note, d20 tables per type, and a budget check. Bumped to v0.5.
- [playtest/v0.32/](../../playtest/v0.32/README.md) — the Trick action line in `heroes.md`, and the rules version
  stamp in all seven files.
- [README.md](../../README.md) — the v0.39 changelog row.
- Not affected: `data/`, the GameSet versions, `premade.json`, `data/pregens.json` and the app. Every shipped Trick
  text is unchanged, so no republish and no migration.

---

## Amended the same day (v0.40, Spark Catalogue v0.6), after review

A review of PR #197 found four rule contradictions in the entries above, all now fixed. They are recorded here
because the PR had already merged.

1. **Going Down is about Wound slots, not 0 Grit** (§6.6). Three Feats were written against a 0-Grit threshold that
   doesn't exist:
   - *Fight On* (Overdrive) now suspends **filling your Wound slots** putting you Down for three rounds, then drops
     you at once. Before, it guarded a threshold that never triggers, so it did nothing.
   - *Rise Again* and *From the Ashes* (Rebirth) now **clear one Wound slot** as well as restoring Grit. Restoring
     Grit alone left every slot full, so the hero went Down again immediately. *Rekindle* already cleared one, which
     made the entry contradict itself; its wording ("one Wound filled in") is now "one Wound slot cleared" to match.
2. **§6.2 now lists Spark Reactions.** The new §10.3 text said the Reaction is "shared with talents, readied actions
   and Bulwark (§6.2)", but §6.2's own list was never updated to include Sparks. It is now.
3. **A Trick may shape how you already fight.** *Carapace* grants d8 unarmed strikes, which the tier's "No damage"
   wording forbade. The rule now reads "deals no damage of its own, though it may shape how you already fight".
   Wildkin claws (d6 unarmed, an ancestry perk) and Riptide's *Undertow* (d8) are the precedent.
4. **The effect menu prices what the catalogue costs.** Four pieces the budget check cited weren't on the menu:
   a Plunder on the Spark Test (1), one Spark Test against each target instead of one for all (2), clearing a Wound
   slot and rising from Down (3), and controlling when a creature acts (4). The menu now has them, and the missing
   Plunders on *Pistol Strike* (now 4 of 5) and *Devour* (now 7 of 10) are counted.

Also: the budget check no longer claims "every Spark" sits under budget when it costs only Techniques and Feats. It
says plainly that Tricks aren't costed, that several buy more than their 1 point (*Redline*, *Carapace*), and that
this is deliberate for now. §10.4's "roll a d20 on that type's Spark table" says what an open result means, since
17 of 20 are blank.

**Why this wasn't caught before merging:** the self-review checked the diff for leftover code, GameSet violations and
the ripple across versions and packets. It did not read the new rules text back against §6.2 and §6.6, which is where
all four contradictions were. A rules change wants that check too.
