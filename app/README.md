# Emberreach companion app

Live: https://emberreach.morris-heap.com/

A static web app (Vite + React + TypeScript), deployed to Cloudflare by Workers Builds on every push to `main`
([wrangler.jsonc](wrangler.jsonc)). [.github/workflows/app.yml](../.github/workflows/app.yml) checks pull requests.

## Commands (run in `app/`)

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Local dev server (http://localhost:5173/) |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | Lint (oxlint) |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run screenshots` | Sign in as a test account and save a picture of each screen (below) |

## Screenshots

`npm run screenshots` signs in to the live site as a test GM and a test player and saves `<role>-<screen>.png` for each
screen. It only opens pages, and it exits with an error if a sign-in or a screen fails.

```
npm run screenshots -- --role player --screens home,game,/adventures/new --out /tmp/screens
```

| Option | Default | What it takes |
|---|---|---|
| `--role` | `gm,player` | One or both |
| `--screens` | Every named screen but `game` | Names (`home`, `characters`, `adventures`, `maps`, `games`, `friends`, `profile`, `roller`, `game`) or paths that start with `/` |
| `--game` | `Screenshot test Game` | The Game that the `game` screen opens, by its name on Home |
| `--base-url` | `E2E_BASE_URL`, or the live site | `http://localhost:5173` (`npm run dev`) works too, against the live API. A pull request's preview doesn't, because sign-in doesn't work there |
| `--out` | `test-results/screens` | A folder |

The accounts come from `E2E_GM_EMAIL`, `E2E_GM_PASSWORD`, `E2E_PLAYER_EMAIL` and `E2E_PLAYER_PASSWORD`. Never put them in
a file in the repo. The pictures show the account's name, so don't commit those either.

[scripts/screens.mjs](scripts/screens.mjs) takes the pictures and leaves signing in to its caller, so another script can
use it with its own way in.

## Structure

- `src/engine/`: pure game logic (no React), unit-tested. Takes an injectable RNG.
- `src/App.tsx`: UI.
- `../data/*.json`: **game numbers come from here**, not hard-coded. Keep them in sync with
  `rules/` (see CLAUDE.md).

## Current features (iteration 1)

- Test roller: Attribute + Skill + net Plunder/Peril die vs DC, with the degree of result
- Quick picks (a tab beside the Test roller): toss a coin, play rock paper scissors against the app, draw straws, draw from a deck of 52, 54 or your own cards, or spin a roulette wheel or a spinner with your own slots
- Your chips beside the Test roller: draw them, gamble or spend them by colour
- Hero creation, editable sheets, JSON import/export, and account sync (VTTER-56).

## Hero storage

[CharacterRepository](src/characters/repository.ts) uses the API's shared `CharacterSheet` type and parser.
HTTP calls go through [client.ts](src/api/client.ts), using `VITE_API_URL` and a Cognito access token.
A 401 forces one refresh; a second 401 asks the player to sign in again.

Guests save on the device. Signed-in characters have a separate local cache and durable outbox per account.
Edits persist locally immediately and upload after 600 ms without edits. Network failures and 503s retain
the outbox; retries respect `Retry-After`. Pending deletions survive reloads too. Validation errors appear
beside the matching field. An explicit upload button moves guest characters into the signed-in account's outbox.
Import creates a new character; export contains sheet data without account identity.

After the first successful production visit, a service worker caches the app shell for offline reopening.
It never caches API or authentication responses. Offline account access requires the existing tab's session;
guest characters remain accessible while signed out. Browser storage must be enabled and have space.

Sync uses the API's whole-sheet replacement contract: the last successful upload wins if two devices edit
the same character. Cross-device reads refresh from the API when the character list or sheet is opened.
