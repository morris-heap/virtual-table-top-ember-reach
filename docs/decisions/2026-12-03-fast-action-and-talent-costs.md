### 2026-12-03 — A Fast action, and what talents and items cost (VTTER-149)

**In short:** Core rules **v0.5**. Each turn adds a **Fast action** (your turn only); an Action can be traded for a second one. Items cost a Fast action, Deep minerals included. A talent costs your Fast action, or your **Action** if it attacks or harms a foe (Taunt, Mockery, Sanctuary, Volley); Reactions are unchanged. Battle Trance: Fast + 2 Ember, +1 Action to the end of the round. Stunned also takes the Fast action.

**Decision:** A change to core rules §4, §4.7, §6.2 and §6.9. Core rules go to **v0.5**; the GM guide stays at **v0.2**.

1. **Each turn you get a Fast action**, as well as your Action, your Move and your Reaction. You can use it on your
   own turn only.
2. **You can trade your Action for a second Fast action**, as you already could trade it for another Move.
3. **Using an item costs a Fast action:** bandages, a poison vial, a Deep mineral. Crucible, the Kilnheart's
   signature, is unchanged: once on your turn, with no Action.
4. **Using a talent on your turn costs your Fast action.** It costs your **Action** instead when it makes an attack
   or puts a harmful effect on a foe. This replaces §6.2's "use a talent" Action. Reaction talents still use your
   Reaction, and a talent that adds to an attack or a spell, or works on its own, costs nothing more.
5. **Battle Trance** costs your Fast action and 2 Ember, and gives you +1 Action until the end of the round, as a
   temporary effect on your own sheet.
6. **Stunned** also takes away your Fast action, so a Stunned hero can't drink or bandage their way out of it.

What each talent costs to use now:

| Talent | Before | Now | Why |
|---|---|---|---|
| Taunt, Mockery, Sanctuary | Action | Action | A harmful effect on a foe |
| Volley | Action | Action | An attack |
| Silver Song, Shared Dose | Action | **Fast** | Helps allies; no attack, nothing harmful |
| Battle Trance | Action (§6.2) | **Fast** | Point 5 |
| Ember Shield, Last Rites, Inspire, Quick Swallow | Reaction | Reaction | Unchanged |
| Blooded, Twinned, Overchannel, Shove, Pinning Shot, Last Spark, Vanish | Nothing more | Nothing more | They add to an attack or a spell, or trigger on their own |

**Why:**
- The round 2 review of the rule format (VTTER-146) found the economy unclear: §6.2 made every talent an Action,
  while some talents only help allies, and the rules never said what using an item costs.
- The designer chose "harm to a foe" over two other readings of "a condition". Counting any effect on another
  creature would have kept Shared Dose an Action. Counting only the §6.9 conditions would have let a Warden or
  Silvertongue taunt and attack every turn.
- Free talents cost the Fast action rather than nothing, so Ember isn't the only limit. A level 1 Silvertongue
  (Ember 6) using Silver Song (about 3.5 Grit to each ally, about 10.5 for three allies) gets **about 10.5 Grit a
  turn and still attacks** (a +5 attacker against Defense 12 hits 70% of the time, plus 15% Glancing hits: about 5
  damage). With no limit it could sing three times in one turn, about 31.5 Grit, which is most of a level 1 party's
  Grit. Before this change the song cost the attack.
- Battle Trance gives the same number of Actions as before: under §6.2 it spent your Action to give two. Now it
  spends your Fast action, so a Blade in trance can't also use an item that turn unless it trades an Action.
- Deep minerals are treasure doses, so they count as items. Before, a Kilnheart could swallow any number in a turn.

**Affects:** rules/core-rules.md (§4, §4.7 Deep minerals, §6.2, §6.9 Stunned, title v0.5), data/core.json,
data/character.json and data/creation.json (`version` 0.5; talent costs in `creation.json`), app/src/engine/help.ts
(the Deep minerals help), README.md (status and roadmap), tools/importer/labels/gamesets/emberreach.json (the Fast slot,
the trade, `use-item`, and the talent costs), tools/importer/coverage/emberreach/character.json (the talent rows),
docs/object-model/rule-format.md (the economy table). No sheet or GM guide numbers change: foes don't use the economy,
and the sheet doesn't list turn actions. The sampled Emberreach labels quote v0.4, so `npm run rules -- verify` no
longer matches them; that is expected (they are a dated measurement).
