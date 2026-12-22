# ADR 0024: Scene images

- **Status:** Accepted (2026-12-22)
- **Jira:** VTTER-223. Builds on [ADR 0003](0003-backend-dynamodb-lambda.md) (signed links),
  [ADR 0017](0017-live-shared-table.md) (the live table) and [ADR 0022](0022-npc-and-foe-portraits.md) (one-way keys).

## Context

An author uploads pictures to an adventure and the GM shows them at the table, one at a time. Players must not get one early, or
learn that one waits. A signed link shows the object's key to whoever holds it.

## Decision

- **Same private bucket, a one-way key:** `scene/<digest>/<digest>`, made as a portrait's is, from the author's `sub` (the token's,
  or the Game's GM's), the adventure's id and the image's id.
- **The list is on the adventure's record** (`images`: id and name), changed only by the image routes. A save of the adventure
  never writes it, so an editor left open can't undo an upload. The API makes the id and adds it, on the condition that the list is
  under its limit, before it signs the upload. That is what makes the limit hold.
- **The author's routes:** `GET` and `POST /adventures/:id/images`, and `DELETE /adventures/:id/images/:imageId`, read under the
  caller's own id. A saved scene may name only images on the list, and one a scene names can't be deleted (409).
- **On the live item,** the stage's `slides` holds the scene's image ids as they were when the GM moved there, which one is up, and
  whether it is shown. The live change is `slide` (`at`, `shown`), for the GM alone. One image is a deck of one.
- **Views:** the GM gets `slides: { count, at, shown }`. A player gets `image: true`, only while it is shown.
- **The table's route:** `GET /games/:id/stage/image`, through the member pointer, signs the image that is up. For a player whose GM hasn't
  shown it, the answer is the same 404 as with none. A step or a show
  changes the stage's `rev`, and the page then asks again. While nothing is shown, a step changes neither `rev` nor `lastChange`, so
  the GM can look ahead without a sign of it.
- **Built-ins:** `images` in `data/adventures/<id>.json` gives each an `id`, a `name` and a `file` in `app/public/scenes/<id>/`. A test fails
  when a file is missing.

## Consequences

- No new item kind, index, bucket or IAM action.
- A link already handed out works until it runs out (5 minutes), even after the GM hides the image.
- An upload that never arrives leaves its name on the list. The app takes it off again; if that fails too, the author can remove it.
- Changing the adventure during a Game doesn't change the deck that is up. Moving to the scene again does.
- A friend who reads a shared adventure sees that a scene has images, not the images.
- An image is at most a portrait's 200 KB, so a detailed one is made smaller until it fits (`sceneImage` in `data/app.json`).
