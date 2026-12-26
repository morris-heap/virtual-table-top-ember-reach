### 2026-12-26 — Exporting a story (VTTER-324)

**Decision**

- **Export** is on the editors of a saved Mythos, Saga and adventure, for its author alone. A friend who can read one gets no export, and no
  API route was added: the app gathers what the author's own routes already send.
- **A Mythos** brings the author's Sagas set in it and their adventures, **a Saga** its Mythos and its adventures, and **an adventure** itself
  alone. Each adventure brings its images, its portraits and the maps its scenes show. A thing used twice goes in once.
- **An adventure in no Saga is exported by itself.** Nothing links it to a Mythos. A map no scene shows isn't in any export.
- **Before the download** the app lists what is in the file and says that it holds the GM notes and secrets.
- **Nothing is left out unsaid.** What was deleted is named. An image that can't be fetched is named, and the author tries again or downloads
  without it.
- Built-in adventures and maps stay references. Who can read a thing isn't in the file.

**Why:** Authors want to back up a world, move it or give it to someone. The rest follows from the [package file](2026-12-26-package-file.md).

**Affects:** app/ (the three editors), `data/gamesets/shipped.json` (now says each GameSet's version), [package-format.md](../package-format.md).
No API route, infra or game rule changed.
