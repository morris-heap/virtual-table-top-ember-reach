### 2026-12-18 — GameSets, not code: shared code names no game (VTTER-249)

**In short:** Locked. No change or ticket hardcodes a game's rules, stats, names or numbers in code: they live in `data/gamesets/<id>/` (and the `/data` it points at), work with the importer, and another GameSet must run with no code change. Each GameSet lists its words and data files in `glossary.json`; `tools/gameset-guard` fails CI when shared code (`api/src`, `app/src`, `tools/importer/src`; tests and `app/src/slice/` exempt) names one or imports one, and the Claude hook blocks the edit. Older code is in `allow.json` against a ticket, and that list only shrinks.

**Decision:** A product rule, locked by Cameron. No change to any game's rules, so the core rules stay at **v0.32**.

1. **No change or new ticket may hardcode a game system's rules, stats, names or numbers in code.** They live in the
   GameSet (`data/gamesets/<id>/`, and the `/data` files it points at), are read through it, must work with the
   importer (`tools/importer`), and must support building new GameSets. Emberreach is just one GameSet: write tickets
   and code so another GameSet works with no code change.
2. **Each GameSet lists its own words and data** in `data/gamesets/<id>/glossary.json`: its terms, `/data` lists whose
   names are game words (`namesFrom`), the plain-English words it also uses (`common`, skipped), and the `/data` files
   that hold its rules (`data`). Its `hero.json` live and table properties count too. A new GameSet brings a glossary.
3. **The GameSet guard** (`tools/gameset-guard`) fails CI when shared code (`api/src`, `app/src`,
   `tools/importer/src`) names one of those words, in code rather than comments, or imports one of those files. Tests,
   fixtures and the per-game slice folder (`app/src/slice/`) are exempt. The Claude guardrail hook blocks such an edit
   before it is made.
4. **Code written before the rule** is listed in `tools/gameset-guard/allow.json`, each file against a ticket
   (VTTER-249, or VTTER-248 for adventures). The list **only shrinks**: CI fails if a file gains an unlisted word, if the
   list gains anything the base branch's didn't, or if it lists something the code no longer needs.
5. The live-table tests (`api/test/live-agnostic.test.ts`, `app/src/engine/live-agnostic.test.ts`) and the table
   engine's (`app/src/slice/gameset.test.ts`) stay, and hold those files tighter.

**Why:**
- The app is universal (VTTER-130): a second GameSet (Fissionbreak) already exists, and every Emberreach word in
  shared code is work someone must undo before another GameSet runs.
- A rule in CLAUDE.md can be missed; a failing check can't. Listing the older code keeps the check on from today
  without rewriting it in one go.
- A skill loads only when invoked, and this rule applies to every change, so it is a rule plus a check, not a skill.

**Affects:** `CLAUDE.md`, `data/gamesets/*/glossary.json`, `tools/gameset-guard/`, `.claude/hooks/guardrails.js`,
`.claude/settings.json`, `.github/workflows/gameset-guard.yml`, `api/test/game-words.ts`.
