# Screen check (`tools/screens`)

Shows what a branch does to every screen **before it ships**. `/check-screens` runs it, and `/close-work` runs that.

```bash
cd tools/screens && npm ci     # once; app/ and api/ need their npm ci too
node check.mjs                 # about 15 seconds
node check.mjs --save          # after the changes are accepted: updates docs/screens
```

It runs two versions of the whole app on this machine: this branch, uncommitted work included, and the commit on `main`
it started from. Each has its own API and a database in memory. It signs in as a GM, as a player and as a visitor, takes
a picture of every screen, and compares the two versions. The report (`out/report.txt`) names each screen that changed,
the words and controls that went or came, and a before-and-after picture.

- **It skips itself** when the branch changes nothing that can show on a screen: only tests, docs, infra or tools, or
  rules text that no page shows.
- **It never touches the live site, AWS or Cognito**, and costs nothing. So it doesn't test real sign-in, the live
  updates' socket or real portraits. `npm run screenshots` in `app/` pictures the live site.
- **The data is made up** (`seed.mjs`), saved through the API, and names no game: it comes from the shipped GameSets, so a
  new GameSet gets pictures with no change here.
- **Dice thrown for a picture** land on 1, and the API isn't told, so no picture changes the next.
- **Two runs of the same code match**: the clock, the ids, the dice and who is online are fixed.
- **Phone sizes** are pictured only for screens laid out another way there (`view` in `screens.mjs`), such as a Game's table.
- **Something that stays in view** gets a picture of the window alone, scrolled halfway down (`halfway` in `screens.mjs`).
- **Each state is a Game of its own,** so `room.mjs` lets this API's GM run more than the app's limit.
- **A new screen** needs a line in `screens.mjs`. `npm test` fails until every route has one. So does a feature no picture
  shows, such as a dialog. The check pictures `main` with the same list, so a new line also gets a picture of how the app
  looked before. Where `main` has no such button yet, that is the screen the button is added to.

## The saved pictures

[docs/screens](../../docs/screens/) holds the last accepted look of each screen, in `gm/`, `player/` and `visitor/`, with
its outline (the words and controls on it) as text. They are a record, not what the check compares with, so a stale one
never raises a false alarm. Only pictures that changed are written, to keep the repo small. On a merge conflict in there,
take either side, then run the check and `--save` again.
