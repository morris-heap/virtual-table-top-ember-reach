# Companion app (`/app`)

*Claude Code loads this file when it works with files in this folder. The rules for the whole repo are in the root
[CLAUDE.md](../CLAUDE.md).*

Vite + React + TypeScript static site, served at https://emberreach.morris-heap.com/ by a Cloudflare Worker with static
assets (`app/wrangler.jsonc`). Cloudflare Workers Builds deploys it from `main` (build `npm ci && npm test && npm run build`
in `app/`, then `npx wrangler deploy`); `.github/workflows/app.yml` checks pull requests. The domain `morris-heap.com` and its DNS are at Cloudflare. See [docs/adr/0001-companion-app-stack.md](../docs/adr/0001-companion-app-stack.md).

- **PR previews:** each pull request gets a Cloudflare preview build (`npx wrangler preview`), which posts a `*.workers.dev`
  Preview URL on the PR. Sign-in doesn't work there (the preview origin isn't a Cognito callback URL).
- **Root `wrangler.toml` is a workaround, not a duplicate:** Cloudflare's preview builds ignore the dashboard's root
  directory, build command and Preview command, and run from the repo root. The root file builds `app/` and uploads
  `app/dist`. Keep its `name`, `compatibility_date` and assets settings in step with `app/wrangler.jsonc`, and don't
  delete it until Cloudflare fixes preview builds (VTTER-67). Both files need a `previews` block.

- **Screens and routing:** signed-in players get Home (`Home.tsx` and `home/`, VTTER-320: the Game being played, the other Games, the newest Mythos, maps, characters and online friends, each labeled with its GameSet; `FirstVisit.tsx` for someone with nothing), Characters (`/characters`,
  `/characters/new`, `/characters/<id>`; the UI says Character, as code and the API do, and the old `/heroes` addresses still work), Adventures (`/adventures`, the editor, built-ins, Sagas at `/sagas/<id>`, VTTER-236, all listed by Mythos on the Sagas tab at `/sagas`, `Sagas.tsx`, VTTER-319, and Mythos at `/mythos/<id>`, `MythosPage.tsx`, with its editor at `/mythos/<id>/edit`, VTTER-239, listed with their Sagas on the section's Mythos tab at `/mythos`, `Mythoi.tsx`, VTTER-341; `/mythos/<id>/sagas/new` and `/mythos/<id>/maps/new` start a Saga or a map in one, and `/sagas/<id>/adventures/new` writes an adventure for a Saga, VTTER-318), Maps (`/maps`, and the map editor at `/maps/<id>`, VTTER-74, lazy-loaded from `app/src/maps/` each shown as a still picture (`MapPicture.tsx`) under the Mythos it belongs to, VTTER-340; `/maps/new` opens the new map form), Games, Profile and the Test roller (which also holds the 3D **Dice tray** tab, VTTER-79, lazy-loaded from `app/src/dice/`, and the **Quick picks** tab, VTTER-300: a coin, rock paper scissors, straws, a 52, 54 or own deck, a roulette wheel and a spinner with slots you write, on one device, with no game's rules).
  The **Fissionbreak slice** (`/slice/fissionbreak`, VTTER-133, linked from the Test roller, lazy-loaded from `app/src/slice/`)
  plays two Frames on one device with no API: its rules run in the **table engine** (`app/src/engine/gameset/`), which
  loads a published GameSet version, checks it with the importer's own checker (imported, never ported) and refuses
  what it hasn't built. **The engine names no game**: `app/src/slice/gameset.test.ts` fails if a word of Fissionbreak's
  GameSet appears in it, so keep game words in `app/src/slice/` and the GameSet file.
  The **Emberreach slice** (`/slice/emberreach`, VTTER-155, also linked from the Test roller) plays the Pocketwarden boss
  fight the same way, from Emberreach's newest version (through `data/gamesets/fights.json`). Which GameSets have a slice is `slices` in `data/app.json`.
  The sheet page's **practice roll** (VTTER-89, `characters/PracticeRoll.tsx`, lazy) runs one attack through the same engine from
  `data/gamesets/fights.json` and saves nothing. Nothing else in the app but the slice may import that file: a fight is read through the API's view.
  The top bar (`Shell.tsx`) links Home, Characters, Adventures, Maps, Library and Friends, and on a phone Friends is an icon beside your account. `sectionOf` says which one a screen lights up. Routes are a pure table in `app/src/router.ts` (hand-rolled, no router library), and `/` must stay Home because
  it is the Cognito redirect. Calls to the API go through `app/src/api/client.ts` and never send a user id.
  Built-in adventures are `data/adventures/*.json`, each file named for its id. A new one needs no code: run
  `node tools/gameset-guard/shipped.mjs`, which gathers them into `data/gamesets/built-ins.json` for `api/src/built-in.ts` (VTTER-237, VTTER-252). The app reads
  them from `GET /built-ins` (summaries; the full text only with `?spoilers=1`, behind the spoiler button) and
  **never imports `data/adventures` or `built-ins.json`**: `npm run build` fails (`app/scripts/check-bundle.mjs`) if scene text, a secret or
  a hook reaches the bundle. The same goes for the built-in maps (`data/maps/*.json`, `built-in-maps.json`, VTTER-225): the app gets
  their names from `GET /maps`, and one whole only as a copy or on the GM's stage. A Game sends the full adventure only to its GM (a solo player owns their Game); every other
  member gets `playerViewOfAdventure` (title, level range, summary), built field by field: never a scene's title or read-aloud text, since players see only the stage (VTTER-221). An adventure names its
  **GameSet** (`gameSet`, VTTER-248), fixed once made; one saved before, and a built-in that names none, is the default
  GameSet's. A Game takes its adventure's GameSet and refuses an adventure of another. A built-in's `summary` is
  what players see, so keep its twist out. Renaming one keeps its old id in its file's
  `formerIds`, because saved Games point at it. Games (VTTER-72, `/games/:id`) are created from an adventure on Home,
  and each member brings one of their own characters (VTTER-77). `/games` is the public browse list (VTTER-76): a Game
  appears there only when its GM made it public **and** ticked listing, which are two separate opt-ins. The
  friends list (VTTER-73, `/friends`) is mutual: a request by player ID that the other player accepts. A friend can read
  an adventure whose visibility is `friends` (`/friends/<playerId>/adventures/<id>`, read-only), and `public` visibility
  stays refused ([ADR 0009](../docs/adr/0009-friends.md)). A **Saga** (VTTER-236, [ADR 0018](../docs/adr/0018-sagas.md)) is an
  ordered list of references to built-in or the author's own adventures; each row shows the adventure's own level
  range, and the warnings (Any level, a drop in level, adventures friends can't open) never block. A friend reads a
  `friends` Saga at `/friends/<playerId>/sagas/<id>`, where an adventure that isn't shared is a placeholder. A **Mythos**
  (VTTER-239, [ADR 0019](../docs/adr/0019-mythos.md)) is the world or universe a Saga is set in (never call it only a world): prose entries grouped by type, each with
  player-safe text and author-only GM notes. A Saga may name one of its author's Mythoi in the same GameSet; a Mythos never
  stores its Sagas, and play never writes to it. A friend reads a `friends` Mythos at `/friends/<playerId>/mythos/<id>`. Friends can also chat (VTTER-109,
  `/friends/<playerId>/chat`, the same page component as `/friends`, VTTER-342: `Friends.tsx` is the list, `FriendChat.tsx` the open friend, `Chat.tsx` the thread): plain text, polled, never push, and **not** a chat platform ([ADR 0010](../docs/adr/0010-friend-chat.md)). A friend shows **online** while the app is open and visible
  (VTTER-73, a heartbeat from every page, mutual friends only: [ADR 0012](../docs/adr/0012-presence.md)). **Scope is locked** (2026-11-25, VTTER-92; amended 2026-11-29, VTTER-130): the app
  runs **GameSets that we make** ([ADR 0014](../docs/adr/0014-gamesets-and-property-tables.md)) and automates their rules. Don't add dynamic lighting (light sources, bright/dim light), 3D terrain, a user
  scripting language, a GameSet editor for users (for now), a content marketplace or built-in video/voice. **Fog of war is
  in** (amended 2026-11-26): party or per-token vision, the GM's toggle per Game, always filtered by the API, never the
  client ([ADR 0011](../docs/adr/0011-layered-map-objects.md)). Joining a
  GM's Game is always free to the player. **Party size has no hard cap**: the GameSet's `party.recommendedMax` (5 in Emberreach's `data/core.json`) is advice, so
  warn, never block. The warning counts **characters**, not members, because each character adds a turn to every round.
- **Pre-made characters** (VTTER-227): `PremadeCharacters.tsx` lists a GameSet's (`premadeOf` in `engine/premade.ts`) on Characters, the new
  character page and a Game's character picker, and saves a copy like any other character. It draws nothing for a GameSet with none.
- **Equipment and attacks** (VTTER-357): `engine/equipment.ts` works out what an attack shows from the item and grip it came from. Never read a linked attack's `toHit` or
  `damage` off the sheet: they are blank unless the player typed one. `SheetEdit` passes every change through `keepAttacks`.
- **The creation guide's progress** (VTTER-356): `characters/CreationSteps.tsx` stays at the top of the window in the sheet's Edit mode, as a row of steps or, on a
  small screen, one bar that opens them. It sets the page's `scroll-padding-top`, so whatever scrolls into view stops below it.
- **A Game's table screen** (`/games/<id>`, VTTER-259): `TableScreen.tsx` places the pieces and names no game, `engine/tableScreen.ts`
  has its rules (three layouts: `wide`, `side`, `phone`), and `PlayView` in `GamePage.tsx` fills it. One panel shows at a time, picked by its tab (VTTER-344, [decision](../docs/decisions/2026-12-25-side-panel-tabs.md)); one put away stays mounted and laid out, so it keeps its place. It fills the window and the
  page never scrolls, only panels do. A piece the Game's GameSet doesn't have isn't rendered. Whatever is staged fills `.stage`; with nothing staged, `EmptyStage.tsx` shows the GameSet's logo (VTTER-260).
  Members, invites and Delete Game are at `/games/<id>/settings`, the same page component, so the live connection carries over.
  Along the bottom, `Hand.tsx` (sleeve and fanned cards) and `TokenStacks.tsx` (VTTER-263) offer only what the API's view allows. What a token can do
  is on the token (`engine/tokenMenu.ts`), never in the list of actions, and there is no taking one back (VTTER-374, [decision](../docs/decisions/2026-12-29-one-turn-bar.md)). A pot
  of tokens shows to everyone, and only the GM can open it (VTTER-281). A
  rule about what a card may do goes in the table engine, never there. `Card.tsx` draws any deck from the GameSet's ranks, suits and `labels.cards`.
- **Enemies on the map** (VTTER-305): `MapEnemies.tsx` in the GM panel picks what to add, and `StageMap.tsx` takes the tap that places it. What can
  be added is the GameSet's (`addableTypes` in `engine/pieces.ts`), and a GameSet with none shows no such part.
- **Starting a fight** (VTTER-352, [decision](../docs/decisions/2026-12-27-start-combat.md)): `useStartCombat.ts` holds the GM's one pick, shared by the map (as a `MapAim`) and the list in
  `StartCombat.tsx`, over `engine/fightStart.ts`. Who may be picked is the API's `skip`. The form in the GM panel shares its fields (`FightFields.tsx`).
- **Adding to a fight** (VTTER-353, [decision](../docs/decisions/2026-12-27-add-to-a-fight.md)): `useAddFighters.ts` and `AddFighters.tsx`, opened from the turn bar. The pick itself is
  `useFighterPick.ts`, shared with starting one. Who may be added, and when they first act, is the view's `joining`.
- **A map's unit and scale** (VTTER-273, [decision](../docs/decisions/2026-12-31-map-scale.md)): `engine/mapUnits.ts`, shared with the API and the importer. Read them with `unitOf` and
  `scaleText`, since an older map has none of its own, and change the unit with `withUnit`, which keeps the real size of what is on the map. No rule reads the scale yet.
- **The grid over a map** (VTTER-346, [decision](../docs/decisions/2026-12-26-grid-button.md)): `useGridChoice.ts` keeps this device's choice, and `gridLines` in `engine/mapView.ts` draws from the
  map's size alone. Never let what is on a map change the grid: a player could read something hidden from it.
- **Doors on the map** (VTTER-209): `StageMap.tsx` lays the live view's `doors` over the map it read, and reads the map again only when the stage's `found` goes up.
  What can be done to one is the API's `can`; the page never works it out.
- **The portraits** along the bottom of the table screen (VTTER-348, `People.tsx`, rules in `engine/people.ts`, [decision](../docs/decisions/2026-12-25-portraits-at-the-table.md))
  show who the presence heartbeat says is here. They have their own room and never lie over the stage.
- **The turn bar** (VTTER-262, `TurnBar.tsx`, rules in `engine/turnBar.ts`) draws the fight view's `order` for any turn order. Never sort turns
  or match fighters to tokens in the app: `tokens` in the view says which is which, and leaves out what this member may not know.
- **A turn** (VTTER-311): `TurnStrip.tsx` is what is left to spend and what opens for whoever is tapped, over `engine/turnOptions.ts`, which sorts what
  the view's `turn` and `can` say. It shows when the view has a `turn` for this member; a GameSet whose turns end by hand gets `FightMoves`.
  The hand and tokens are part of the same bar and are never put away (VTTER-374).
  Tapping something left lists all it can go on (`spendList`, VTTER-354). The headings, the lines and why something can't be done come from the API.
- **Aiming an action** (VTTER-240): `useAim.ts` holds the one pick that the map and the list share, over `engine/aiming.ts`. Who is in range comes from
  the fight view (`targets`, `far`, `unsure`); only an area is worked out here, as a preview, and the API decides.
  An area shows its hexes from the start (`firstPlace`) and follows the mouse until a tap sets it down, with the map zoomed in on its reach until then or the person moves it (VTTER-372, [decision](../docs/decisions/2026-12-28-cones-and-feet.md)); only one set down is sent.
  A wall takes two picks, where it starts and then the way it runs ([decision](../docs/decisions/2026-12-28-walls-that-stay.md)). Those that stand are the view's `walls`, drawn by `MapCanvas` and never by the saved map.
  With a map up nobody on it is listed (VTTER-375, [decision](../docs/decisions/2026-12-29-pick-on-the-map.md)): `MapAim`'s `offMap` is who has no token to tap, the only ones
  `AimList` names. On a small screen `TurnStrip` says the aim, so nothing lies over the map.
- **Undo** (VTTER-337): the button in `FightControls` shows the live view's `undo` and sends its number back. What can be undone is the API's to say.
- **A fight runs itself** (VTTER-360, [decision](../docs/decisions/2026-12-28-combat-runs-itself.md)): the API ends rounds and fights and draws hands. Never send one of those from an effect.
  The view's `ended` says how the last fight ended, and `autoDraw` is there only where the choice is yours.
- **What everyone holds** (VTTER-264, [decision](../docs/decisions/2026-12-23-everyones-cards.md)): `Others.tsx` draws the rows of `engine/others.ts`, beside the stage or on
  the rows of a phone's Table panel. They only read. A sleeved card comes as null to all but its holder, so never expect its face.
- **The docked sheet** (VTTER-261): `PlaySheet.tsx` draws the GameSet's play layout (`play` in `screen.json`, rules in `engine/playSheet.ts`) for
  your own character or anyone's. Its numbers are the live view's `stats`, never worked out here; a table's rows and the full sheet
  (`TableSheet.tsx`) are the sheet the API lets this member read. To show something else there, change the layout, not the component.
- **Starting, pausing and ending an adventure** (VTTER-230): `AdventurePlay.tsx`. What a member may do outside a session comes from
  the API's view (`canEdit`, `canSetTable`, `canMove`, `play.status`), so hide a control by those, never by a rule of its own.
- **Dice on the stage** (VTTER-234, `StageDice.tsx`): the fight view's `rolls` hold results that are already fixed, and
  `dice/landing.ts` throws dice that land on them. Never decide or change a result in the app. Anything else that rolls at the table
  should send its dice in that shape. **Thrown by hand** (VTTER-266, VTTER-301, [ADR 0023](../docs/adr/0023-dice-thrown-at-the-table.md)):
  what is in `StageDice`'s `hand` is grabbed and flung on the stage, and asks the API what it shows as it leaves the hand. Your own
  dice wait in `StageTray.tsx`, along the bottom of the stage (VTTER-345, [decision](../docs/decisions/2026-12-25-dice-on-the-stage.md)); `TableDice.tsx` is only the Dice tab's settings.
  Anything else along the bottom of the stage adds `var(--tray, 0px)` to its `bottom`, or the tray covers it. **Checks** (VTTER-228): `CheckRoll.tsx` is the player's prompt over the stage and the roll on the sheet, `CheckCalls.tsx`
  the GM's panel, `CallCheck.tsx` the GM's button and form over the stage, both with `CallForm.tsx` (VTTER-347, [decision](../docs/decisions/2026-12-27-call-a-check.md)), and `RollCardBody.tsx` a roll wherever one shows: the stage, the log, a fight and a practice roll (VTTER-333), its result word first. The page only shows what the API sent, so never work out a degree there. The Test roller's tray (`DiceTray.tsx`) is the other way round and shares only the solids, looks and physics.
- **Between scenes** (VTTER-232): `Rests.tsx` is a player's rest, rolls and allies; `StoryPanel.tsx` is the GM's rests, attitudes, allies and counters.
  The view says who may do what (`seats[].can`, `willing`), so never work that out in the page.
- **The GM panel and the party** (VTTER-233, [decision](../docs/decisions/2026-12-23-gm-panel-and-party.md)): what only the GM has goes in `GmPanel.tsx`; `TablePanel.tsx` is
  the Table tab for everyone, one row each by `tableRows` in `engine/others.ts`, with the rest folded (VTTER-312); `TableSheet.tsx` is a sheet to read. The players' view (`usePlayersView.ts`) asks the API with `asPlayer`, never works it out here.
- **An adventure's prompts** (VTTER-231): `Prompts.tsx` shows what the API sent under the turn. Which show, and to whom, is never worked out in the page.
- **Running the scenes** (VTTER-156): `ScenePanel.tsx` is the GM's scene, its end and every way on; `engine/sceneRun.ts` works out next, back and last, and
  what a scene's end takes away (the API runs that part). Never block a move.
- **The People button** (VTTER-373, `PeopleButton.tsx`, [decision](../docs/decisions/2026-12-29-people-button.md)): on the stage for everyone, whatever is staged. It opens a window over
  the table and never changes the side panel. `engine/gallery.ts` sorts everyone this member was sent into foes, characters and NPCs, and one picked opens large. An NPC marked `away` was met earlier; never say a player's `away` NPC is in the scene.
- **Portraits of NPCs and foes** (VTTER-224): `usePortraits.ts` reads the links once for the Game page and `CastFace.tsx` draws one, or initials.
  A built-in adventure's are files in `public/portraits/<adventure id>/`, named by an entry's `portrait` in `data/adventures/`.
- **Scene images** (VTTER-223): `AdventureImages.tsx` uploads them in the editor, `SceneFields.tsx` puts one or a slide deck on a scene, and
  `StageImage.tsx` shows the one that is up. A built-in adventure's are files in `public/scenes/<adventure id>/`, named by its `images`.
- **Exporting a story** (VTTER-324, [decision](../docs/decisions/2026-12-26-export-a-story.md)): `ExportStory.tsx` is the button and its box, `storyExport.ts` reads the
  author's own things and `engine/storyPackage.ts` makes the files. Something new in a Mythos, Saga, adventure or map must be added there, or a backup loses it.
- **The game being looked at** (VTTER-343, [decision](../docs/decisions/2026-12-24-switch-games.md)): `useGame()` (`gameContext.ts`) gives the one picked and `shows(gameSet)`.
  Every list of things that have a GameSet filters by `shows`, and a new thing is made in `current`. `GameProvider.tsx` keeps the pick on the account; `engine/gameChoice.ts` has
  the rules, `GameSwitcher.tsx` the menu, which shows only with two or more GameSets `offered`. On a list of the picked game's things give `GameSetTag` `listed`: it then names only another game.
- **Report a problem** (VTTER-336, [decision](../docs/decisions/2026-12-27-problem-reports.md)): `ReportDialog.tsx`, opened from the user menu (`auth/AccountBar.tsx`). What one
  holds, and its limits, are in `engine/report.ts`, which the API imports. Send nothing new in it without showing it in the form, and never anything from the page itself.
- **The Library** (VTTER-349, [decision](../docs/decisions/2026-12-24-library.md)): `Library.tsx` at `/library/<game>/<book>/<chapter>/<section>`, for anyone, signed in or not.
  It shows one GameSet's books: `/library` the picked game's, `/library/<game>` that one's. A page that belongs to a GameSet passes it to `Shell`, for its menu and its colours.
  `vite/books.ts` (a Vite plugin) builds each GameSet's books from `rules/` and `docs/lore/` by its `rulebook.json` and `books.json` and stops the build on a problem, so
  never import a rules file or copy its text into the app. `engine/books.ts` lists the books and searches one.
- **The rulebook over a page** (VTTER-316, [decision](../docs/decisions/2026-12-26-rules-over-the-page.md)): `Shell` gives every page its GameSet's rulebook
  (`RulesDialog.tsx`), and `RulesButton` or `RulesContext`'s `open(<chapter>/<section>)` opens it. Use that for any "Read the rule" link, never a web address.
- **Back to the link after sign-in** (VTTER-334): `auth/returnTo.ts` remembers the page someone left to sign in from. Cognito still returns to `/`, and
  an address is only followed through `router.ts`. A route a visitor can use signed out must be listed in its `sentTo`.
- **The front page** (VTTER-321, [decision](../docs/decisions/2026-12-23-front-page-dive.md)): `front/DivePage.tsx` draws the GameSet's `landing.dive`, `front/dive.ts` plays its
  scene against the scroll, and `front/scenes.ts` lists the scenes. A GameSet with none gets the plain page in `Landing.tsx`. Keep to the
  [budget](../docs/art/sea-dive/README.md#the-budget).
- Commands (run in `app/`): `npm install`, `npm run dev`, `npm test`, `npm run lint`, `npm run build`.
  **Run test, lint and build before you commit app changes.** `npm run sim` reruns `rules/fissionbreak.md` §10 at full
  size through the table engine (minutes; `SIM_SCALE=0.1` for a tenth) and prints the time per request.
- **Screen check:** `/check-screens` pictures every screen of a branch next to `main` before it ships
  ([tools/screens](../tools/screens/README.md)). A new route needs a line in `tools/screens/screens.mjs`, or its test fails.
- **End-to-end tests** (`app/e2e/`, Playwright) run against the **deployed** app with `npm run e2e`, not on pull
  requests: they sign a throwaway user up through the real Cognito managed login, so they need the `ember-reach`
  AWS profile. `e2e/throwaway-user.ts` deletes the Cognito user **and** its profile and `_player` rows afterwards;
  deleting only the user would leave an orphaned player ID holding its slot. Override the target with
  `E2E_BASE_URL`. Keep them serial (`workers: 1`): each one writes to the real table.
- **Screenshots of the signed-in app:** `npm run screenshots` signs in as a test GM and a test player (VTTER-276). Options
  and the accounts it needs are in [README.md](README.md#screenshots). It opens pages one at a time on purpose: the live
  API's request limit is shared with real players.
- **Tests split by environment.** `npm test` runs two Vitest projects: `unit` (`src/**/*.test.ts`, Node) and
  `component` (`src/**/*.test.tsx`, jsdom + Testing Library, set up in `src/test-setup.ts`). Put a component test
  in a `.tsx` file or it runs without a DOM. Keep pure logic in `.test.ts` so it stays in the fast Node project.
- Game logic goes in `app/src/engine/` as pure functions with an injectable RNG, and every rule gets unit tests.
- **Game numbers come from the GameSet, never hard-coded** (see *GameSets, not code* in the root file): `data/gamesets/<id>/` and the
  `/data` values it already points at. A new number goes in the GameSet folder, never as a new key in a shared
  `data/*.json` file. When a rule's numbers change, update `rules/*.md` **and** the data in the same change (this is
  part of the ripple check in the root file).
- Vite `base` is `/`. Still use relative or base-aware paths (`import.meta.env.BASE_URL`) for assets.
