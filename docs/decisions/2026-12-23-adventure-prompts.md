### 2026-12-23 — An adventure's own prompts (VTTER-231)

**In short:** An adventure's file may hold short rules that show at the table when they matter. The GM alone reads one unless the author wrote it for players, and a prompt never changes anything.

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **A prompt is the adventure's, not the GameSet's and not the code's.** `prompts` in the adventure's file has each one's title,
   words and when it shows: a scene, a counter's value, a round, a foe's turn, condition or value, a character's condition, or a
   value of the whole fight. The code knows none of them by name.
2. **A prompt tells, and a person does.** It rolls nothing and changes nothing. What the GameSet's tables already automate
   (the Pocketwarden's swings, his pockets, Upend him, Oswin's one-click Test) stays there.
3. **The GM's alone by default.** The author marks one for `everyone`, or for the player of each `character` it is about, and
   words it for them. The API filters. The GM is told who else reads it.
4. **A mark is public.** The few words a prompt puts on a character's token ("In a pocket") are seen by every member.
5. **Each person puts a prompt away for themselves.** It returns when it next comes up. The GM's start as titles, and a player's open.
6. **At most 30 prompts** to an adventure (`limits.maxPrompts`). There is no editor for them yet: the form keeps what is there.

**Why:**
- A boss with rules of his own is why an adventure is worth playing, and flipping to the notes in a fight loses them.
- Giving the GameSet more Properties for one foe would put an adventure's story in every game (VTTER-288 settles that).

**Affects:** `api/src/prompts.ts`, `api/src/adventure.ts`, `app/src/Prompts.tsx`, `data/adventure.json` (limits),
`data/adventures/pocketwarden.json`, [ADR 0020](../adr/0020-fights-on-the-live-table.md), VTTER-231. No rules text.
