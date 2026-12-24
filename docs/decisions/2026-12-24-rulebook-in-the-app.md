### 2026-12-24 — The rulebook in the app (VTTER-315)

**Amended the same day by [the Library](2026-12-24-library.md):** the menu says Library, the addresses are under `/library`, and the GM guide is a book of its own.

**Decision**

- `/rules` is the default GameSet's rulebook, `/rules/<game>` any other's, and every chapter and section has its own address. Anyone may read it,
  signed in or not. The menu has it between Maps and Friends, and the front page links to it.
- The files in `rules/` are the only copy. The app is built from them on every deploy (`app/vite/books.ts`), so a changed rule
  needs no other edit. A GameSet's `rulebook.json` names the files, their order, what is left out, and the cover's cards and shortcuts. One with
  no such file has no rulebook and no link.
- Players don't get: open questions, writers' notes, design budgets, simulator results, the GM's summary of Bosses, and the GM guide. A
  book that would show one, or that points at a heading that isn't there, fails `npm run gameset -- check` and stops the build. The build also
  fails if left-out text reaches the app some other way.
- The rules keep their section numbers (§6.7), because the text refers to them, and each one is a link.
- Dread stays in: its chips are in plain sight of everyone.

**Why:** the only rulebook was a Markdown file on GitHub, written for the people making the game. A second copy for players would fall out of step.

**Affects:** `app/src/Library.tsx`, `app/vite/books.ts`, `tools/importer/src/gameset/books.ts`, `data/gamesets/<id>/rulebook.json`, and the notes in
`rules/core-rules.md`, `rules/sparks.md` and `rules/fissionbreak.md` that were rewritten as writers' notes. No rule changed.
