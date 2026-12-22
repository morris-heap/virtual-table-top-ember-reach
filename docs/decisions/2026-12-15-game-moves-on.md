### 2026-12-15 — A Game moves on to the next adventure (VTTER-230)

**In short:** Amends 11-22 *Games*. One adventure at a time; when one ends, the GM picks the next for the same Game. Members, heroes (after write-back), settings and the table log carry over; adventure state and hero live state start fresh. The Game keeps a history. Only the GM moves it on; a solo Game only to a built-in.

**Decision:** Product rules for the companion app. No change to the d20 rules. This **amends
[Games: the table people play from](2026-11-22-games.md)** (2026-11-22), where a Game had exactly one adventure.

1. **A Game plays one adventure at a time, and can move on.** When the GM ends the current adventure, they can pick the
   next one for the same Game, built-in or their own, and start it.
2. **What carries over:** the members, the hero each brought (with the results written back at the end of the last
   adventure, [hero live state](2026-12-06-hero-live-state.md)), the Game's name, visibility and settings, and the table log.
3. **What starts fresh:** the adventure's state (current scene, what has been shown, its counters) and each hero's live
   state, which starts again from their sheet. Dread resets at the start of each session as usual (core rules §6.8);
   chips carry over because they are the hero's (§6.7).
4. **A Game keeps a history** of the adventures it has played, with when each started and ended. The log of an earlier
   adventure stays readable.
5. **Only the GM moves a Game on.** A solo Game moves on to another built-in adventure only.
6. Everything else in the 2026-11-22 decision stands: one GM (or none), private or public, the GM invites and removes,
   no hard cap on party size.

**Why:**
- A group that finishes *The Pocketwarden* wants to play the next adventure together, with the same table, heroes and
  history. Making them create a new Game and re-invite everyone loses the log and adds friction for no benefit.
- Heroes already carry results between adventures through the write-back, so the Game is the natural place for a campaign.
- Keeping one adventure *at a time* keeps every rule that reads "the Game's adventure" (the player view, maps, scenes)
  unchanged.

**Affects:** api/ (the Game item's adventure reference becomes the current one, plus a history), app/ (end adventure and
choose the next), data/game.json (a history limit if needed), docs/adr/0006-games.md, VTTER-230. No rules text.
