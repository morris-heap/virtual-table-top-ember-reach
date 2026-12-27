# Rules consistency checker

Checks that a game's documents say the same numbers as its data, and that no word the game has retired comes back
(VTTER-39). CI runs it on every pull request (`.github/workflows/rules-check.yml`). It has no dependencies.

| Command (from the repo root) | What it does |
|---|---|
| `node tools/rules-check/check.mjs` | Checks every GameSet that has a `consistency.json` |
| `node tools/rules-check/check.mjs emberreach` | Checks one |
| `npm test` (in this folder) | Seeds a wrong value in every fact and every retired word, and expects each to be caught |

A failure names the file, the line, what it says and what the data says. Fix whichever is wrong. If the rule itself is
changing, use `/change-rule`.

It checks the numbers and words listed, not whole sentences: a rule reworded to mean something else still passes.

## `data/gamesets/<id>/consistency.json`

What to check belongs to the GameSet, so the code here names no game. The file isn't part of a published version, so
changing it needs no patch.

- **`docs`**: the documents that must agree. A path that ends in `/` is a whole folder.
- **`facts`**: each has an `id`, and `in`, the documents that must say it. Any other document in `docs` that says it is
  checked too. If one in `in` stops saying it, that fails, so a reworded sentence never switches a check off.
- **`retired`**: `words` (each old word and what it is now), more places to look (`alsoIn`), places not to (`skip`), and
  `allow`, single lines that may keep a word, each with a `why`. An `allow` entry whose line is gone fails.

A fact is a table or a phrase:

```json
{ "id": "Difficulties", "rows": "core.json#difficulties", "key": "Difficulty", "columns": { "DC": "dc" }, "in": ["rules/core-rules.md"] }
{ "id": "Chip cap", "says": "(?<base>\\d+) \\+ level", "is": { "base": "./tokens.json#cap.base" }, "in": ["rules/core-rules.md"] }
```

| Key | What it means |
|---|---|
| `rows` | The data's rows: one pointer or a list of them. `by` is the field that names a row (`name` if left out) |
| `key`, `columns` | A table: the column that names the row, and the others with the field each prints. `"+{dodge}"` is that text with the value in it. Every table with these columns is checked |
| `says`, `is` | A phrase: a regular expression with named groups, and the pointer each must equal. With `rows`, the group `row` names the row and `is` gives fields of it |
| `skip` | Row names to leave alone, as patterns |
| `every` | `false` when the documents in `in` needn't have every row |

A pointer is `file.json#path` in `data/`, `./file.json#path` in the GameSet's folder, or `version:rules/x.md`, the version in
that document's title. Bold, italics, case and the order of a list don't count.

A retired word written with a capital counts only with it, so an old class called "Blade" doesn't stop anyone writing
about a blade. Test files are never searched.
