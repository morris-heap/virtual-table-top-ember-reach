### 2026-12-24 — Roll results in words, and the DC as a Game setting (VTTER-333)

**Decision:** Product rules for the companion app. No change to any game's rules. It amends
[players roll checks blind](2026-12-15-hidden-checks.md) and point 3 of [shared dice](2026-12-22-shared-dice.md).

1. **Everyone reads how a roll came out**, in the GameSet's own word. The word comes first and largest, in the GameSet's colour, then
   what came of it, who rolled what, the total, and last and small the dice and what was added. The word is always written
   out, never told by colour alone, and a screen reader says it first.
2. **It is one card everywhere:** on the stage once the dice land, in the table log, in a fight and for a practice roll on the
   sheet. In a fight it takes the place of the line of numbers. A free throw has only its total.
3. **Show DCs to players** is a setting of the Game, the GM's alone, off to start with, and it may change at any time, a fight
   included. On, a player sees the number in the prompt before rolling and on the result. It covers a foe's Defense on a
   player's attack too. Off, the API never sends a player the number.
4. **It counts from the next roll.** What a roll showed is fixed when it is rolled: turning the setting on never reveals an earlier
   roll's number, and turning it off doesn't take back one already shown.
5. **The GM may make one check secret.** Players then see only their total, as before, whatever the setting is.
6. **Still the GM's alone, either way:** what a check is for, its label and its kind, how a group did, and a GM's own roll until they show the table.
7. **It is the GameSet's.** The words and colours are the degrees of its `roller.json`; a fight's rules name one on a `note` step
   (`degree`), looked up in `labels.degrees` of `combat.json`. The setting is one of `gameSettings` in `character.json`, with
   `anyTime` and `targets`. A game with other degrees works as it is, and one with none shows the total and the text.
8. **Damage shows how it adds up** (added the same day, at Cameron's request): under the result, each die with what it is for, each
   bonus by name, and what doubled or halved it, in the order the rules work it out, ending in the number dealt. It is the rules' `sum` on a `note`
   step, so the GameSet names every part. Whoever may read the result may read its sum. Emberreach **0.35.26**.

A lock on a map has no DC yet (VTTER-209). When it has one, it follows the same setting.

**Why:** At the table people had to work out from a line of numbers whether they had hit. A word can be read at a glance. Some
GMs like the target in the open and some don't, so it is theirs to pick. Stamping each roll keeps a number that was hidden
hidden.

**Affects:** `app/src/RollCardBody.tsx`, `app/src/StageDice.tsx`, `app/src/engine/rollCard.ts`,
`app/src/engine/gameset/rollCards.ts`, `api/src/` (`table-checks.ts`, `fight.ts`, `table-log.ts`, `free-throws.ts`,
`game-settings.ts`), the rule format's `note` step and Emberreach **0.35.25**.
