# The package file

One file that holds a GameSet, or a story, with the media it uses (VTTER-322, VTTER-323). An export writes it and an import reads it.
The writer, the reader and the check are one module, [tools/importer/src/package/](../tools/importer/src/package/), for the
browser and the command line. The choices behind it are in the [decision](decisions/2026-12-26-package-file.md).

## Layout

A package is an ordinary ZIP file:

```
manifest.json    what the package is, and every other file in it
content/         JSON files
media/           images (audio and video come with VTTER-283)
```

| Kind | `content/` holds |
|---|---|
| `gameset` | `gameset.json`: one published version, byte for byte as published |
| `story` | One JSON file for each thing, in `mythos/`, `sagas/`, `adventures/` and `maps/` |

A path is names of letters, digits, `_`, `-` and `.` between slashes, up to 200 characters. No name starts with a dot. Two paths may
not differ only in case.

## The manifest

```json
{
  "kind": "story",
  "formatVersion": 1,
  "name": "The Drowned Coast",
  "gameSet": { "id": "tidewrack", "version": "1.2.0" },
  "files": [
    { "path": "content/mythos/coast.json", "type": "application/json", "size": 812, "sha256": "…" },
    { "path": "media/hull.webp", "type": "image/webp", "size": 90211, "sha256": "…" }
  ]
}
```

`gameSet` is the GameSet in the package, or the one a story needs and the version it was made with. A story never holds its GameSet.
`files` lists every file but the manifest.

**`formatVersion`** goes up when an older reader couldn't read the new shape. A reader refuses a newer one.

## References

A reference to a file in the package is an object with one key: `{ "$file": "content/maps/deck.json" }`.

| In a story | Named by |
|---|---|
| A Saga's `mythos`, a map's `mythos` | `$file`, or null |
| A Saga's `adventures`, in order | `$file`, or `{ "source": "builtin", "id": "…" }` |
| A scene's `stage.map` | `$file`, or `{ "source": "builtin", "id": "…" }` |
| An adventure's `images`: `{ id, name, file }` | `file` is a `$file` |
| A scene's `stage.imageId` and `stage.imageIds` | The `id` of one of the adventure's `images` |
| A foe's or NPC's `portrait` (optional) | `$file` |
| A scene's `enemies` and `npcs` | The `id` of one of the adventure's own |

Everything else in a Mythos, Saga, adventure or map is as the app saves it, and each names its `gameSet`. Who can read it
(`visibility`) isn't in it: that is the account's, and what an import saves starts private.

A **GameSet version** is never rewritten, because a published version never changes. It names a picture by its path in the app's
public folder (`gamesets/<id>/logo.svg`), and the package has that picture at the same path under `media/`.

**Nothing of an account goes in:** no owner, player ID, stored id, storage key or signed link. An exporter gives images and files
names of its own. The check refuses the ones it can tell by their shape, so it backs up the exporter and doesn't replace its care.

## Exporting a story

The Export button on the Mythos, Saga and adventure editors (VTTER-324) makes a story package in the browser, from the author's own
routes. [storyExport.ts](../app/src/storyExport.ts) reads the story and [storyPackage.ts](../app/src/engine/storyPackage.ts) builds its
files. Each file and image gets a number (`adventure-1.json`, `image-2`), never its stored id.

| Export from | Holds |
|---|---|
| A Mythos | It, the author's Sagas set in it, and their adventures |
| A Saga | It, its Mythos if it has one, and its adventures |
| An adventure | It alone |

An adventure brings its images, its portraits and the maps its scenes show, and each thing goes in once. A map names its Mythos only when
that Mythos is in the package. Something deleted since it was named is left out, and so is an image that can't be fetched if the author
downloads without it. The app names each one first.

## The check

It runs on every package written and read, before anything is saved, and gives every problem it finds as a line of plain words. It refuses:

- an unknown kind, or a newer format version;
- a file that is missing, not listed, listed twice, or not the size and SHA-256 listed;
- a path that isn't as above, so none leads out of the package;
- a type the kind doesn't accept, a file that isn't the type its name says, and one over its size;
- too many files, or too much once unpacked. Unpacking stops at the limit, whatever size the file claims;
- a reference to nothing or to the wrong sort of thing, and content for another GameSet;
- anything of an account's, as above;
- a ZIP that is damaged, encrypted, split or ZIP64.

A problem that leaves the rest unreadable, such as an unknown kind, is reported alone.

It checks connections, not whether an adventure or a map is a good one. Whatever saves it checks that, with the reader it uses for one
made in the app. Whether the app has the GameSet, or a built-in adventure or map, is for the import to say.

## Limits

They are product settings, in `package` in [data/app.json](../data/app.json). A story's image types and size are `portrait` there, the
same as an upload's.

## SVG files

An SVG can hold a script. A story package takes none. A GameSet package, which only we make, takes one if everything in it is on a short
list of shapes, colours and styles, with nothing loaded from outside the file. Show one only as a picture (`<img>`), never as part of the page.
