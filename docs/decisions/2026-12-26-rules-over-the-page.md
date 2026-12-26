### 2026-12-26 — The rulebook over the table and the sheet (VTTER-316)

**Decision**

- The table screen, the full sheet read at the table, a character's page and the new character page have a **Rules** button. It opens the rulebook of
  the GameSet the page belongs to, over the page, with its search and contents. A GameSet with no rulebook has no button.
- **Nothing under it reloads.** The book is a dialog over the page and has no address of its own while it is there, so the live connection, a half-written
  message and an open panel stay as they were. A link into another book opens in a new tab.
- It opens again at the section last read, for as long as the browser tab is open, one place for each GameSet.
- **A help link in `screen.json` names a section of the GameSet's rulebook** (`rule.anchor`: `<chapter>` or `<chapter>/<section>`), never a web address,
  and may be left out. `npm run gameset -- check` refuses one that isn't there, for every row of a pick. `help.rules`, the address on GitHub, is gone.
- The GM gets the same players' text. The other books stay in the Library.

**Why:** Cameron asked for the rulebook to be in reach everywhere. The old links left the app for a Markdown file on GitHub, and one of them pointed at a
heading that had been renamed, which nothing noticed.

**Affects:** `app/src/RulesDialog.tsx`, `RulesButton.tsx`, `Library.tsx`, `Shell.tsx` and `characters/Help.tsx`, `app/src/engine/books.ts` and `help.ts`,
`tools/importer/src/gameset/sections.ts`, and Emberreach's `screen.json` (version 0.35.31). No rule changed.
