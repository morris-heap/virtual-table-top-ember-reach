# Printed books (`tools/print`)

Builds a GameSet's books as PDFs, ready to print on Letter paper, with a cover, a contents page and bookmarks.

```bash
cd app && npm ci               # once: the browser is the app's Playwright
node tools/print/build.mjs     # from the top of the repo: the default GameSet's rulebook, in exports/
```

If Playwright says it has no browser, run `npx playwright install chromium` in `app/`, once.

| Command | Builds |
|---|---|
| `node tools/print/build.mjs` | The default GameSet's rulebook |
| `node tools/print/build.mjs emberreach/gm-guide` | That book. The name is its address in the Library |
| `node tools/print/build.mjs --all` | Every book of every GameSet |

- **The text is the Library's.** The files in `rules/` and `docs/lore/` stay the only copy, and `rulebook.json` and `books.json` say
  what each book holds and leaves out ([decision](../../docs/decisions/2026-12-24-library.md)). To change what a book says, change those.
- **The look is `print.css`.** A GameSet gives its cover's colour, its icon and its words. Nothing here names a game.
- **A book is printed twice**: the first time to learn which page each heading is on, the second with those numbers in its contents.
- **PDFs aren't committed.** `exports/` is ignored by git.
- Arrows (→) aren't in the fonts, so they come from the computer's own, and can look a little different on another one.
- `npm test` here needs nothing installed.

Why it works this way: [ADR 0026](../../docs/adr/0026-printed-books.md). The fonts, Alegreya and Alegreya Sans, are under the
SIL Open Font License, in `fonts/`.
