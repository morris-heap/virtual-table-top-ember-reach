### 2026-12-06 — Starting Attributes are a point-buy (VTTER-168)

**In short:** Core rules **v0.9**. Every Attribute starts at 0 with 6 points, 1 point = +1. Max +3 before Ancestry, on one Attribute only; one may drop to −1 for a 7th point. Then the Ancestry bonus (+4 cap at level 1). Same total (+6) and peak as the old array, which stays legal. The sheet stores `ancestryBonus`. Calling and Background skill ranks go on for you; skills stay locked until a Background is chosen. Guided steppers (Attributes and skills) stop at the limits; saving is never blocked.

**Decision:** Core rules go to **v0.9**. This amends Game identity #8 ([v0.1 foundation](2026-11-19-v0-1-foundation.md)):
Attributes are still flat modifiers, but the starting array is gone.

1. **Every Attribute starts at 0, and you have 6 points.** Each point raises one Attribute by 1.
2. **Most before Ancestry is +3, and only one Attribute can be at +3.**
3. **You may lower one Attribute to −1** for a 7th point. No Attribute starts below −1.
4. **Then add your Ancestry bonus.** The cap of +4 at level 1 is unchanged.
5. **The app stores where the Ancestry bonus went** (`ancestryBonus` on the sheet), so a Human, Wildkin or
   Hollowborn chooses it instead of the app guessing. Heroes saved before this have none, and the app works it out
   from their Attributes.
6. **Guided creation (level 1) holds the steppers to these limits.** This narrows the
   [character sheet UI decision](2026-11-24-character-sheet-ui.md) ("the guide warns and never blocks") for
   Attributes and skills: the steppers stop at the limits, but saving is never blocked, and above level 1 both
   stay free to edit.
7. **The Calling and Background ranks go on for you** (§3 step 4, §4 already say they *give* them; the app used to
   leave them for you to place). Each is labelled on its skill row, and guided creation won't lower a skill below
   them. Skills stay locked until you choose a Background, and you can't spend more ranks than you have.

**Why:**
- Players read the old screen as points to spend, then found it was six fixed values to place, with chips that
  couldn't be clicked and an Ancestry bonus they had to add by hand. Points match what the screen already looked
  like.
- **Same power.** The old array adds up to +6 (3 + 2 + 1 + 1 + 0 − 1). A full point-buy also adds up to +6: 6 points,
  or 7 points with one −1. The old array is still a legal build, so every existing hero and the seven playtest
  heroes stay legal.
- **Same peak.** The highest Attribute at level 1 is still +3 + Ancestry = +4, so a hero's best attack is unchanged:
  d20 + 4 + Skill rank 2 against Defense 13 hits on 7+, **70%**, before and after.
- **One +3 only.** Without it, +3 +3 +1 0 0 −1 is legal, and a Warden could have Might +4 and Grace +3 (Dodge) at
  once. Limiting +3 to one Attribute keeps a hero's second job a step behind its first, as the array did.
- What's new is flatter spreads, like +2 +2 +2 0 0 0 or +2 +2 +1 +1 0 0, for players who want a generalist.

**Affects:** rules/core-rules.md (§3 step 3, §3.1, title v0.9), data/creation.json (`attributePoints` replaces
`attributeArray`, `version` 0.9), data/core.json, data/character.json and data/pregens.json (`version` 0.9),
api/src/sheet.ts (`ancestryBonus`), app/src/engine/sheet.ts and help.ts (point counting), app/src/characters/SheetEdit.tsx
(the Attributes step), their tests, tools/importer/coverage/emberreach/character.json (`step-attributes`),
docs/mockups/character-sheet-edit.html, README.md (status and roadmap), and the playtest packet's version titles.
