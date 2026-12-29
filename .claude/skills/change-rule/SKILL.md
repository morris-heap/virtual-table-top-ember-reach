---
name: change-rule
description: Change a GameSet's rule (Emberreach, Fissionbreak or another) properly. Gets the user's approval, logs a dated decision, updates the rules file and its version, updates the GameSet's data to match, removes any settled open question, and runs the ripple check so every number agrees everywhere. Use when the user types "change-rule" or "rule", approves a rule or balance change, settles an open question, or asks to change a game number.
argument-hint: "[the rule or number to change]"
---

# /change-rule: change a game rule, all the way through

A rule change in this repo is never one file. The rules text, the decisions log, the machine-readable
numbers in the GameSet, the character sheet, the GM guide, the playtest packet and the README all have to agree, and the
app and API read the data at runtime. This skill is the CLAUDE.md "How we establish rules" workflow.

The files and terms named below are Emberreach's. Each GameSet keeps its own: Fissionbreak's rules are in
`rules/fissionbreak.md` and its numbers in `data/fissionbreak.json`. Never carry a rule from one GameSet to another.

**The user approves the rule before anything is written.** A proposal is not a decision. Never write
a `docs/decisions.md` entry for a rule the user hasn't explicitly approved — that log is the record
of what's locked, and a speculative entry corrupts it for every future session.

## 1. Pin down the change, and show the math

**Read only what the change touches.** Run `grep -n "^#" rules/core-rules.md`, then read that section and the ones it
cites, not the whole file. Do the same for the GM guide and the packet. Don't reopen a file you've already read.

State the rule as it is now and as it would be, with the section reference. Then, for any balance or
number change, **show the expected numbers** — CLAUDE.md requires it:

- Hit chance at level 1 against a typical Defense, before and after.
- Rounds to go Down, for the Calling affected, before and after.
- Chips drawn and spent per round for a party of four, and Heat against Dread at the start of each round, if chips are in play.
- How often the die lands in each band, for a Plunder/Peril change.

For an Emberreach combat change, get the numbers from the simulator (`npm run sim -- --help` in `tools/combat-sim/`,
`--foes` to try new foe numbers). Say what it leaves out when that matters to the change. For Fissionbreak, use
`npm run sim` in `app/`.

Check it against what's already locked:

- **The decisions index**, already loaded with CLAUDE.md. Open a full entry in `docs/decisions/` only if its row touches
  this change. If an entry already decides this, say which, and treat the change as reopening a locked decision. That needs the user's explicit agreement to overturn it.
- **The Game identity section** at the top of that index, with its later amendments. Changing one of its nine items is a
  much bigger conversation than a number tweak, so flag it as such.
- **The design pillars** in README.md — players roll to hit and to dodge (in the Storyteller GM style the GM rolls nothing), fail
  forward, one core roll, tactical but not fiddly.
- **Open questions** at the end of `rules/core-rules.md` — if this settles one, note which.

## 2. Get approval

Put the change, the math and the consequences to the user in a few lines and wait. Use
`AskUserQuestion` when there are two or three concrete options worth choosing between (for example a
Grit formula of `8 + 3/level` versus `7 + 4/level`), with the expected numbers for each.

Nothing below happens until the user says yes.

## 3. Write it, in this order

**a. The decisions entry.** A new file `docs/decisions/YYYY-MM-DD-slug.md` in the established format, plus a
one-line row at the **top** of the "Everything else" table in `docs/decisions.md` (date, title linked to the
file, the locked rule in one sentence of about 150 characters). A rule every task needs (a core mechanic) also goes into the index's locked sections in full:

```
### YYYY-MM-DD — Title (VTTER-<n>)

**Decision:** <numbered list of what is now true>

**Why:** <the reasoning, including the math that settled it>

**Affects:** <every file changed>
```

Use today's date. Number the decision points when there's more than one. Say which version the rules
move to, or say explicitly that the rules stay at their current version when the change isn't a game
rule.

**b. The rules file.** Update the section, keeping the text short, imperative and addressed to the
player as "you". Keep the game terms capitalised — Test, Plunder, Peril, Grit, Wound, Ember, chip, Heat,
Dread, Calling, Strong success — and introduce no synonyms.

**c. The version.** Bump the **minor** version in the rules file's title for a batch of rule changes, and
the GM guide's title too if its numbers moved. Read the current version from the title. The decision entry has to mention
the new one.

**d. The data.** The app and API read the data, never the Markdown, so a number that changes in `rules/` and not there ships
a game that doesn't match its own rules.

- **A value that already exists:** change it where it is. That's `data/gamesets/<id>/`, or the shared `data/*.json` file
  that folder points at.
- **A new rule or number:** it goes in `data/gamesets/<id>/`. Never add a key to a shared `data/*.json` file; the GameSet
  guard fails on it.
- **A changed catalogue name or text:** add the old one to the GameSet's `migrations.json`.
- **A published version** in `versions/` never changes, and Games run the newest one. Publish the change as a patch ("To change
  a settings file" in `tools/importer/README.md`), or tell the user it needs a new edition if a patch may not make it.
- Then run `node tools/gameset-guard/shipped.mjs`.

**e. Open questions.** Remove any question this settles from the list at the end of
`rules/core-rules.md`. A decided question left in the list gets re-answered differently later.

## 4. Ripple check — make every number agree

Run `node tools/rules-check/check.mjs` first: it names each document whose main numbers no longer match the data. A new
number that several documents repeat gets a fact in the GameSet's `consistency.json`, and a renamed term goes in its
`retired.words` ([format](../../../tools/rules-check/README.md)). It doesn't cover everything, so also grep.

For **each** number, name or formula that changed, grep the whole repo and fix every occurrence:

```bash
grep -rn "<the old number or term>" rules/ sheets/ data/ playtest/ README.md app/src/ api/src/ docs/ tools/ \
  --exclude-dir={node_modules,dist,decisions,versions} --exclude={fights,shipped,built-ins}.json | cut -c1-240
```

Search for the number with its term (`Grit 105`, not `105`), and put every term in one grep with `-e`. The skipped files
are generated, locked or history. `shipped.mjs` rewrites the generated ones.

The places that hold game numbers:

| File | Holds |
|---|---|
| `rules/core-rules.md` | The rule itself, and the derived-number formulas in §3.5 |
| `rules/sparks.md` | Spark effects and costs |
| `rules/quickstart.md` | The rules in brief for new players, with the core rules' version in its title. A test checks its main numbers, not every sentence |
| `rules/gm-guide.md` | Foe stat blocks, encounter budgets, number tables |
| `sheets/character-sheet.md` | The sheet template — must match the rules |
| `README.md` | The pitch and any headline numbers |
| `data/gamesets/<id>/` and the `data/*.json` it points at | Everything the code reads |
| `playtest/v0.32/` and `data/pregens.json` | The packet in use and its heroes. No check covers the packet's text |
| `tools/combat-sim/` | The combat rules as the simulator plays them, and `heroes.v0.30.json` |
| `app/src/engine/`, `api/src/` | Formulas, which must read from the GameSet |
| `tools/importer/coverage/emberreach/` and `tools/importer/labels/shared/emberreach.json` | The rules in the rule format. The shared file's numbers point at `/data` (`data`), and its formulas cite the rules section: `npm test` in `tools/importer` fails until they agree |

Past decision entries in `docs/decisions/` are history: leave their numbers alone.

If you find this rule's number hard-coded in `app/` or `api/`, move it into the GameSet. Report any other hard-coded
number you notice instead of fixing it here.

## 5. Test and check

- Every rule gets a unit test in `app/src/engine/` as a pure function with an injectable RNG. Update
  the tests for the changed numbers, and add one for the new behaviour.
- Run the rows of [checks.md](../close-work/checks.md) that match what you changed, once, after every edit is done. A data
  change touches several packages. Show only failures and the summary: `set -o pipefail; npm test 2>&1 | tail -n 40`.

## 6. Report

Say what changed, in one short block: the rule before and after, the new rules version, the files
updated, the numbers the ripple check moved, and the tests that now cover it. Then `/close-work` ships it.

## When the rule isn't approved

If the user hasn't decided yet, don't write anything to `docs/decisions.md` or the rules files. Add
the question to **Open questions** at the end of `rules/core-rules.md` instead, phrased as a question
with the options and the math. That's the holding place for an undecided rule, and `/change-rule` picks it
up from there once the user settles it.
