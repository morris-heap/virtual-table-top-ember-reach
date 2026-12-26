### 2026-12-26 — The package file (VTTER-323)

**Decision**

- A GameSet, or a story (a Mythos, its Sagas, their adventures and maps), travels as **one ZIP file** with a manifest, `content/` and
  `media/`. The format is in [package-format.md](../package-format.md).
- **One module writes, reads and checks it**, in the browser and on the command line. The check runs before anything is saved and reports
  every problem. The writer runs it too, so it can't make a package the reader would refuse.
- A reference names a file or an entry in the same package, or something built in. **Nothing of an account goes in**: no owner, player ID,
  stored id, storage key or signed link.
- A story names the GameSet it needs and the version it was made with, and never holds it. A GameSet version is packed byte for byte.
- Everything in a package is **data, and nothing in one runs**. A story takes no SVG. A GameSet package takes one only when everything in it is
  on a list of safe parts.
- **No ZIP library.** The browser and Node compress and unpack by themselves, so only the ZIP headers are ours.
- The limits are product settings in `data/app.json`: 2,000 files, 256 MB unpacked, 4 MB for a JSON file, 1 MB for a GameSet's picture. A
  story's images follow the upload limit.

**Why:** Cameron asked for one file that holds the JSON and its media, and matches them up again when it is opened. A library would have to be
installed in the app and in the importer, and code they share can't load it from both. Anyone can make a package file, so it is checked as
something a stranger wrote.

**Affects:** `tools/importer/src/package/`, `data/app.json`, `docs/package-format.md`. No screen, route or game rule changed.
