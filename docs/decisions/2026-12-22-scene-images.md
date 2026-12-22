### 2026-12-22 — Scene images and slide decks (VTTER-223)

**Decision:** Product rules for the companion app. No game rule changes.

1. **An author uploads images to an adventure** and puts one, or a slide deck of several in order, on a scene's stage. A deck is
   the adventure's own images, never an uploaded presentation file. The limits are `maxImages` and `maxSlides` in
   `data/adventure.json`. Types and size cap are a portrait's; an image is shrunk whole, never cropped.
2. **Moving to a scene puts its image up for the GM only.** The GM presses Show, and may hide it again or look ahead through
   the deck first. Once shown, every member's stage follows each step. A solo player sees it at once.
3. **A player learns nothing of an image that isn't shown:** not that one waits, how many slides there are, or any name.
   Coming back to a scene starts unshown again.
4. **An image a saved scene uses can't be removed.** Take it off the scene first, as with maps. Deleting the adventure
   deletes its images.
5. **A built-in adventure's images ship with the app** and follow the same rule at the table. Someone who guesses a file's
   address can open it: they are ours, and not a secret worth a private store.
6. **Licensing is the author's responsibility,** and the upload screen says so.

**Why:** a picture can give a scene away as surely as its title, so the GM chooses the moment.

**Affects:** `data/adventure.json`, `data/app.json`, `api/` (adventure images, the live table's stage,
`/games/:id/stage/image`), `app/` (adventure editor, the stage), [ADR 0024](../adr/0024-scene-images.md).
