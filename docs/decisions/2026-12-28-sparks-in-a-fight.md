### 2026-12-28 — What a Spark does in a fight (VTTER-359)

**Decision:** Product rules for the companion app. No game rule changes: the text is `rules/sparks.md`'s and core rules §10.3's.

1. **Every Spark's Tricks run in a fight,** as Threadweave's effects do: offered to a character with that Spark at the stage that unlocks them, under
   *Spark*, for what the catalogue says they cost. The other Sparks' Techniques and Ignited Feats are still text the table applies, until their part of the ticket.
2. **What only the story can settle is a note.** The Action says what happens and the table applies it: Ladle, Taste, pulling a stench back, Pocket,
   Safekeeping, Warmth, Snap, chewing through wood, Grip and Honey. Nothing is worked out for them.
3. **A Trick that offers two things is two entries** where they cost or do something different: Waft and *Waft back*, Chew and *Eat wood*, Carapace and *Claw strike*.
4. **Reek catches everyone in Reach but its user,** friends too. The app can't tell who can smell, so the GM takes the Peril off anyone who can't.
5. **Redline and Lull change how far a token goes in one Move,** and so does Cinnabar's extra zone. Lull shortens one Move, then ends. A foe's Move is the GM's to
   shorten, and one that was made already is put back by hand.
6. **Read the Room tells only the player whose character used it,** a word for how hurt each foe is: Unhurt, Hurt, or Badly hurt from half its Grit down. Never a
   number. With a map up, it says nothing of a foe whose token that player can't see, and the same of one that has none. Which foe is about to move is the GM's to say.
7. **A countered Spark offers no Trick,** and one that lasts (Carapace, Redline) stops counting until the counter is gone.
8. **The GameSet says all of it.** Four general pieces came with it, for any game: an action that may be aimed at its user too (`self`), a condition that
   lasts to the end of its holder's next turn, a value added to how far a token goes (`stride`), and a value shown only to those whose character has a condition (`knows`).

**Why:** Only Threadweave's effects worked in a fight, so anyone with another Spark kept it all by hand. The Tricks come first because every character
with a Spark has them.

**Affects:** `tools/importer/drafts/emberreach.json`, `data/gamesets/emberreach/` (`combat.json`, `sparks.json`, version 0.35.41),
`app/src/engine/gameset/`, `api/src/fight.ts`, `app/src/TurnStrip.tsx`, `tools/importer/src/`, [the rule format](../object-model/rule-format.md),
[ADR 0020](../adr/0020-fights-on-the-live-table.md).
