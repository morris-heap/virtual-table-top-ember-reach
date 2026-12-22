### 2026-12-19 — A slow foe's cards are played last (VTTER-184)

**In short:** Core rules stay **v0.32**. The Barnacle Hulk's "Acts last in the Foes' Phase" is now "Its cards are always played after every other card", held cards included, so it never interrupts. Saved foes are translated on read.

**Decision:** The Barnacle Hulk's trait "Acts last in the Foes' Phase" now reads **"Slow. Its cards are always played
after every other card."** Core rules stay **v0.32** and the GM guide v0.10.

A card held up its sleeve follows the same order, so it doesn't interrupt anyone.

**Why:** The Ember deck replaced the Foes' Phase ([ember deck](2026-12-14-ember-deck-turns.md)). This keeps what the
trait meant. Saved foes are translated on read, on an exact match.

**Affects:** `data/bestiary.json`, `data/foe-renames.json`. The table engine's `card-hands` turn order has it as a hand
rule (`last`), for any GameSet.
