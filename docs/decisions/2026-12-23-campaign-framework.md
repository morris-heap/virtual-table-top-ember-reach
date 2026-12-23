### 2026-12-23 — Campaign framework: travel, downtime and the hearth-town (VTTER-24)

**In short:** Rules go to **v0.38**. Travel is a point-crawl of legs, one Travel Test per leg at a pace the party picks (Careful DC 12 with a Plunder, Steady DC 12, Forced DC 16 with a Peril). Supply is unchanged. Downtime is one activity per hero per week, the GM saying how many weeks pass. The hearth-town has Upgrades bought with silver. Nothing here is stored by the app.

**Decision:** New rules text for Emberreach, §8.5–§8.7. No change to the numbers the code reads, so no GameSet version patch.

1. **Travel is a point-crawl, not a hex-crawl.** A journey is a chain of **legs** between islands and
   landmarks. The rules describe no hex grid and no per-hex movement: the setting is sky-islands and drift,
   and pillar 4 says a grid isn't required.
2. **One Travel Test per leg**, rolled by one hero (Survival + Wits), not a Group Test and not one roll per
   hero. Others may Help (§2.3). A five-leg journey is five rolls, not twenty.
3. **The party picks a pace per leg**, which sets the DC and the Supply rolls per day:

   | Pace | Travel Test | Supply rolls/day | Effect |
   |---|---|---|---|
   | Careful | DC 12, Plunder | 1 | Arrive later; Notice Tests on the way get a Plunder |
   | Steady | DC 12 | 1 | The default |
   | Forced | DC 16, Peril | 2 | Arrive sooner; each hero ends the leg with 1 Peril until a long rest |

4. **The Test fails forward.** Strong success: arrive early, no Supply roll that day. Success: arrive.
   Success at a cost: arrive, but one encounter or one extra Supply roll, the GM's pick. Failure: lost, and
   the leg takes an extra day. Fumble: lost and an encounter.
5. ***Dead Reckoning* now means something exact** (§4.5). Its own wording is unchanged — "the party never
   gets lost and gains +1 Supply die step when traveling" — because that text is in Emberreach's published
   GameSet version, which never changes. §4.5 now says what it *does* on a journey: a failed Travel Test
   becomes a success at a cost, and you skip the first Supply roll of each leg. The talent text itself gets
   rewritten when the next GameSet patch is published (see *Affects*).
6. **Supply is unchanged**: still d8, stepping down on a 1–2, 10 silver a step (§8.1). No data value moves.
7. **Downtime is one activity per hero per week of game time**, and **the GM says how many weeks pass**
   between adventures. The rules write no cap: milestone leveling (§9) already paces advancement.
   The activities are Recover, Restock, Craft or Study, Carouse, Work and Pursue your Oath.
8. **The hearth-town is the party's home base, with Upgrades** bought with silver: Smithy 100, Stores 100,
   Shrine 150, Walls 200, Wayhouse 250.
9. **None of this is stored by the app.** No new item kind, no API route, no screen. The GM tracks the
   journey, the downtime week and the town, as decision 2026-12-18 (Sagas) said: "travel and downtime stay
   in VTTER-24", and there is no Campaign object.

**Why:**
- The ticket's *Done when* is "a GM can run play between adventures". §8 already had Supply, rests, Oaths and
  Attitudes; travel, downtime and a home base were the missing pieces, and the GM had no rule for any of them.
- **One roll per leg** keeps a journey to a few minutes at the table. A Group Test over four heroes is twenty
  rolls for a five-leg journey and makes travel the slowest part of a session, against pillar "tactical but
  not fiddly".
- **The pace numbers.** At a typical level-1 mod of +3 (Survival 1, Wits +2) a Steady leg succeeds **60%**,
  Careful **78%** and Forced **23%**. Forced march is meant to be a gamble a party takes when the clock
  matters, not a free button, so it carries both a Peril and double Supply rolls.
- **Supply stays as it is** because it already bites: a fresh d8 lasts **9 days of travel** on average
  (4 + 3 + 2 at 25%, 33% and 50% a day), so a two-week journey genuinely risks running dry. Changing the die
  would have moved a number the app reads, for no gain.
- ***Dead Reckoning*** was unrunnable as written: "+1 Supply die step" could have meant stepping the die up,
  rolling as if a step higher, or something else. A travel rule had to settle it. The reading goes in §4.5
  rather than in the talent's own text because `callings.json` is held to the newest published GameSet
  version by `tools/importer/test/sections.test.ts`, and `npm run gameset -- publish` currently fails on
  `main` for an unrelated reason (`tables.weapons` is named both in the draft and in the shared
  definitions, VTTER-309), so no new patch can be published in this change.
- **The Upgrade costs** are campaign goals, not shopping. Work earns 2d6 (average 7) silver a week and a kit
  starts with 20, so a 100-silver Smithy is about fourteen hero-weeks of Work, or a share of adventure loot.
- **Nothing is stored** because the Sagas decision already put play in the Game and refused a Campaign object.
  Storing a town would mean a new item kind, an API route and a screen, which is a far larger ticket than
  "a GM can run play between adventures".

**Affects:** rules/core-rules.md (new §8.5, §8.6, §8.7; *Dead Reckoning* in §4.5; title to v0.38),
rules/gm-guide.md (new §6, running a journey and a downtime turn; title to v0.14). No `data/` changes, no
GameSet version patch, no app, API or infra change, and no new test: no number the code reads has moved.

**Still to do (VTTER-309):** rewrite the *Dead Reckoning* text in `data/gamesets/emberreach/callings.json`,
`tools/importer/coverage/emberreach/character.json` and `tools/importer/drafts/emberreach.json` to the §8.5
reading, in the next GameSet patch, once `npm run gameset -- publish` works again. The three edits were made
and reverted in this change because the patch could not be published.
