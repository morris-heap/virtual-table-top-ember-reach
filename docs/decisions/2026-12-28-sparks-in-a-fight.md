### 2026-12-28 — What a Spark does in a fight (VTTER-359)

**Decision:** Product rules for the companion app. No game rule changes: the text is `rules/sparks.md`'s and core rules §10.3's.

1. **Every Spark's Tricks, Techniques and Ignited Feats run in a fight,** as Threadweave's effects do: offered to a character with that Spark at the stage that unlocks them,
   under *Spark*, for what the catalogue says they cost. A Feat costs 3 Heat's worth of chips and comes once a scene, as Threadweave's do.
2. **What only the story can settle is a note.** The Action says what happens and the table applies it: Ladle, Taste, pulling a stench back, Pocket,
   Safekeeping, Warmth, Snap, chewing through wood, Grip and Honey. Nothing is worked out for them.
3. **A Trick that offers two things is two entries** where they cost or do something different: Waft and *Waft back*, Chew and *Eat wood*, Carapace and *Claw strike*.
4. **Reek catches everyone in Reach but its user,** friends too. The app can't tell who can smell, so the GM takes the Peril off anyone who can't.
5. **Redline and Lull change how far a token goes in one Move,** and so does Cinnabar's extra zone. Lull shortens one Move, then ends. A foe's Move is the GM's to
   shorten, and one that was made already is put back by hand.
6. **Read the Room tells only the player whose character used it,** a word for how hurt each foe is: Unhurt, Hurt, or Badly hurt from half its Grit down. Never a
   number. With a map up, it says nothing of a foe whose token that player can't see, and the same of one that has none. Which foe is about to move is the GM's to say.
7. **A countered Spark offers no Trick and no Technique,** and one that lasts (Carapace, Redline, Afterimage) stops counting until the counter is gone.
8. **A rule can move a token** (Blast, Step, Wings, Rush, Follow-Through, Cavitation, and now Web Line and Puppet Strings). Whoever used it picks the hex on the
   map, or leaves the token there. It ends in a free hex, never where someone stands. A hex a hidden token closes is refused like any other blocked one. With no
   map, or no token, the table moves it by hand.
9. **Swallow and Slack answer an attack** after it is made and before its target dodges, for that attack alone, and so does Ember Shield. Brace, Push On and Rise
   Again are asked about when what they answer happens. In the Dice-rolling GM style an attack doesn't wait, so an answer is used before the GM rolls.
10. **Each Spark's cost is paid by the app** where a fight feels it: hunger, the smell, warmth or voice, cracked hands, the crash, growing teeth and drowsiness.
    The crash takes an Action left this turn before one of the next. Rebirth's small loss, and what lasts after the fight, are notes.
11. **An area rolls one Spark Test** and each foe is held to its own number. It drops every Minion of a swarm it hits (GM guide §2.3); an attack on one drops 1, or 2
    on a Strong success. A critical doubles a Technique's damage, and a Glancing hit halves it and does nothing else.
12. **Where the app reads a line of text one way:** a Peril on Presence Tests counts on that character's own Presence Spark Tests; Shroud counts against attackers
    from beyond Reach, for whoever stood in the zone when it was used; Souring helps attacks, spells and Spark Tests at that foe, not dodges or a Test
    against a whole zone; a Frightened foe takes a Peril on its attacks; and Rise Again needs its 2 Ember, because Guttering would fill the Wound slot it clears.
13. **What changes a zone, an object or the ground is a note:** Slick, Barricade (a wall on the map since [VTTER-372](2026-12-28-walls-that-stay.md)), Drift, Unmake, Through, soup poured on a thing, dropped items and hovering.
    Effects drawn on the map are VTTER-110's.
14. **The GameSet says all of it.** Four general pieces came with the Tricks, for any game: an action that may be aimed at its user too (`self`), a condition that
   lasts to the end of its holder's next turn, a value added to how far a token goes (`stride`), and a value shown only to those whose character has a condition (`knows`). Four more came with the Techniques: a `move` that asks where on the map,
    a value that lets a token pass through foes (`passes`), actions that answer an attack before its target rolls (`answers`), and a live value no page lists (`quiet`).
    Two came with the Feats: whole turns in a row on one card (`again`), and a value no rule may lower or raise while a condition holds (`bars`). An area also
    counts the step limit [for each target](2026-12-28-steps-for-each-target.md).
15. **How the app reads the Ignited Feats:**
    - **A countered Feat** takes a Peril on its Spark Tests, each of *All at Once*'s too.
    - ***Blur*** gives three full turns after the one it is used in, and ***Out of Step*** two. They come straight after it on the same card: nobody interrupts, and
      no card is spent. *Overdrive*'s crash waits until they are over. Then its Peril starts, and the next turn is lost.
    - ***Immolation*** lasts to the end of its user's next turn. Its player picks which foes they passed, each once.
    - ***From the Ashes*** is used beforehand, and answers the next time its user goes Down in the scene. *Rise Again* is still asked about first. Which Wound clears is asked
      then, and *Burst into flame* hits the foes within Near. Death rolls aren't skipped.
    - ***Pass the Flame*** reaches any ally who is Down, at any distance.
    - ***Fight On*** counts the round it is used in as the first of its three.
    - ***Erasure*** is one Test against everyone in the zone but its user, friends too. A foe it hits is out of play for good and never rises again. A character it hits is a
      note, and the GM decides.
    - ***Nearly Stopped*** catches everyone in the zone, its user and friends too, with no Test: nothing burns, nobody makes a death roll, and no Grit can fall.
    - ***The Slow Hour*** slows foes only. Each acts at most every other round, and whoever dodges its attacks takes a Plunder.
    - **What a Feat costs its user** lasts the scene, but *Gnaw*'s teeth last until a rest, and *Idle*'s d6 is rolled at the start of each turn.
    - ***True Colors*** sends nobody anything: the GM tells the table what is hidden.
    - **By hand:** *Hull*, *Setting*, *Fill the Sails*, *Clear the Air*, the rest of the party through *Doorway*, *Hullbreaker*, *True Colors*, *Anything*, *The Dam*, a foe
      in *Rout* spending its next Move getting away, what stops *Immolation*, a loud noise that undoes *Idle*'s slowing, what *Silence* does to a foe's
      spells, and the thing *Rebirth* loses.

**Why:** Only Threadweave's effects worked in a fight, so anyone with another Spark kept it all by hand. The Tricks came first because every character
with a Spark has them.

**Affects:** `tools/importer/drafts/emberreach.json`, `data/gamesets/emberreach/` (`combat.json`, `sparks.json`, `character.json`, version 0.35.44),
`app/src/engine/gameset/`, `app/src/engine/pieces.ts`, `api/src/fight.ts`, `app/src/FightTracker.tsx`, `tools/importer/src/`, [the rule format](../object-model/rule-format.md),
[ADR 0020](../adr/0020-fights-on-the-live-table.md).
