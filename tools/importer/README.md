# Game set importer

An internal tool (VTTER-101). So far it does one thing: the **property extractor** (VTTER-102) reads JSON files and
writes a catalog of what is in them, with no code for any one game. It doesn't say what a property means, and nothing
it writes reaches players.

The [data source manifest](data-sources.json) lists which data it may read.

## Run it

In `tools/importer/`:

```bash
npm install
npm run catalog -- --source emberreach --source-version 0.4 --downloaded 2026-11-29 \
  --license licenses/emberreach.txt ../../data
```

| Flag | Needed | Meaning |
|---|---|---|
| `--source` | Yes | A source `id` in the manifest |
| `--source-version` | Yes | The version, release or tag of the data you downloaded |
| `--downloaded` | Yes | The download date, `YYYY-MM-DD` |
| `--license` | Yes | A file holding the license as it read on that date |
| `--out` | No | Output folder. The default is `out/` here |

Pass JSON files, folders, or both. A folder means every `.json` file in it.

The run writes `out/<source>/<version>/catalog.json` and a copy of the license beside it. Running the same source and
version again replaces them.

Put third-party downloads in `sources/`. Git ignores `sources/` and `out/`. **Never commit third-party data.**

`npm test` and `npm run typecheck` check the tool.

## The catalog

`source` holds the stamp: id, name, version, license, attribution, download date, URL, conditions, AI training note,
and the license copy with its SHA-256. `files` holds one entry for each input file, with its SHA-256, `groups` and
`properties`.

Paths start at `$`, the whole file. `.name` is a property, `[]` the items of an array and `{}` the records of a map.

| Group field | Meaning |
|---|---|
| `sourceId` | The source the records came from |
| `path`, `kind` | Where the records are, as an `array` or a `map` |
| `records`, `fields` | How many records there are, and the property names found on them |
| `keys` | For a map, the keys folded into `{}` |

| Property field | Meaning |
|---|---|
| `path` | Where it is |
| `types`, `count` | How many values of each type were found |
| `of`, `frequency` | For a named property, how many objects could have had it and the share that did |
| `examples` | Up to 5 different values |
| `allowedValues` | Present when there are at most 12 different values and they repeat |
| `possibleFormula` | Text that may be a rule or formula (`dice`, `modifier`, `arithmetic`), kept as written |

### How it finds maps

A map is an object whose keys are data, such as names. The extractor treats an object as a map when:

- all its values are objects, there are at least two, and they mostly share property names; or
- it holds other properties too, but at least 10 of its entries, and 80% of them, are records that share property names.

This is a guess from the shape of the data, so check it. A map with one record, or with records that share few names,
is listed key by key. Nothing is lost either way: every run fails if a value in the input has no place in the catalog.

`allowedValues` and `possibleFormula` are guesses too. Treat them as things to review.

## Rules the importer enforces

| Rule | Enforced by |
|---|---|
| Refuse any source that is not listed | The run stops before reading data |
| Refuse any source whose status is not `approved` | The same |
| Refuse an approved source whose `attribution` is empty. Copy the publisher's exact credit text first | The same |
| Stamp the output with the source `id`, version, license, attribution and download date, so a source can be removed and a model retrained | One catalog holds one source, and each group names it. Delete `out/<source>/` to remove it |
| Save a copy of the license as it read on the download date | `--license` is required and copied beside the catalog |

The tool can't check that the files you pass really come from the source you name, or that you met its `conditions`.
You do that. Imported data is only parsed as JSON and never runs as code.

## Sources used so far

| Source | Files |
|---|---|
| `emberreach` | This repository's `data/` |
| `dungeon-world-data` | `json/game_data_basic.json` from [Vindexus/DungeonWorldData](https://github.com/Vindexus/DungeonWorldData), tag 0.0.8. For `--license`, join that repository's `LICENSE` and the [Dungeon World license](https://github.com/Sagelt/Dungeon-World/blob/master/LICENSE) into one file |

## Why not an off-the-shelf tool

[GenSON](https://pypi.org/project/genson/) builds a JSON Schema from samples, and
[quicktype](https://github.com/glideapps/quicktype) infers types, maps and enums to generate code. Neither documents
reporting how often a property appears, giving example values or flagging formula text, which is most of what the
catalog is for. This comparison used their documentation only (2026-11-29): neither tool was run on our data. The
extractor has no runtime dependencies.

## Changing a source's status

- Read the license text or the publisher's licensing page, not a search summary.
- Update `status`, `url`, `checkedOn` and `evidence` in the same change.
- Meet every entry in `conditions`.

| Status | Meaning |
|---|---|
| `approved` | May be imported once it passes the rules above |
| `hold` | Do not import. A named question is still open |
| `excluded` | Do not import |

## Limits

- `approved` means the license reviewed allows commercial reuse with its conditions. It is not legal advice.
- `not-addressed-in-reviewed-text` means no AI training restriction was seen, not that training is cleared. Get legal review before selling a model or game packages.
- Keep third-party content out of Emberreach's rules, `data/` and app. See the original-content rule in [AGENTS.md](../../AGENTS.md).
