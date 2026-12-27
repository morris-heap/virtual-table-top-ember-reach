# ADR 0026: Printed books, from CSS

- **Status:** Accepted (2026-12-27)
- **Jira:** VTTER-30. Builds on [the rulebook in the app](../decisions/2026-12-24-rulebook-in-the-app.md) and
  [the Library](../decisions/2026-12-24-library.md) (VTTER-315, VTTER-349).

## Context

The rulebook should also be a styled PDF, built from the repo's Markdown with one command. The Markdown can't be printed as it is: it
holds writers' notes, open questions and design budgets that readers don't get, and references such as §6.7 that should be links. The
importer's book builder (`tools/importer/src/gameset/books.ts`) already deals with all of that for the Library.

## Decision

- **Chromium prints HTML and CSS** (`tools/print/`). The HTML is made from what `buildBooks` returns, so the PDF and the Library always
  say the same, and a book with a problem isn't printed.
- **The browser is the Playwright that `app/` already has.** The tool has no dependencies of its own.
- **Page numbers in the contents take two printings.** Chromium has no `target-counter`, so the first PDF is read for the page each
  heading is on. The build fails if the second one moved a heading, or if the browser writes its PDFs in a way the reader doesn't know.
- **Any book of any GameSet** can be printed, with no code change for a new one.
- **PDFs are built when wanted**, never committed, and the site doesn't offer them.

## Options not taken

| Option | Why not |
|---|---|
| Pandoc with Typst or LaTeX | Finer typesetting, but two programs to install, and what readers don't get, and the links, would have to be worked out a second time |
| Paged.js or Vivliostyle | They add page numbers and running heads that Chromium now mostly has itself, for one more large dependency |
| WeasyPrint or Prince | Good at paged CSS, but one needs Python and system libraries, and the other a paid license |

## Consequences

- Layout is limited to what Chromium's print CSS does. It has no footnotes and no page number inside a cross-reference.
- Every chapter of a long book starts a page, so some pages end early. Books with short chapters run on.
- Art and a print shop's needs (bleed, CMYK) aren't covered.
