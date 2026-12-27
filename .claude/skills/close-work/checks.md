# Checks, by what changed

The one list of checks for this repo. `/close-work`, `/fix-conflicts`, `/change-rule` and `/create-tests` all use it, and
it mirrors the path filters in `.github/workflows/`. Run each row that matches, from that package's folder.

| Changed | Package | Run |
|---|---|---|
| `app/`, `data/`, `tools/importer/src/`, `rules/`, `docs/lore/` | `app/` | `npm test`, `npm run lint`, `npm run build` |
| `api/`, `data/`, `tools/importer/src/`, `app/src/engine/` | `api/` | `npm test`, `npm run typecheck` |
| `infra/` | `infra/` | `npm run typecheck`, `npm run synth`, and `npm run diff` if a stack changed (needs `aws login --profile ember-reach`) |
| `tools/`, `data/`, `docs/object-model/`, `sheets/`, `rules/`, `docs/lore/`, `api/src/`, `app/src/engine/` | `tools/importer/` | `npm test`, `npm run typecheck`, `npm run gameset -- check` |
| `api/`, `app/`, `tools/`, `data/` | `tools/gameset-guard/` | `npm test`, `node check.mjs` |
| `rules/`, `sheets/`, `playtest/`, `docs/`, `data/`, `app/src/`, `api/src/`, `tools/rules-check/`, any `CLAUDE.md`, `README.md` | `tools/rules-check/` | `npm test`, `node check.mjs` |
| `tools/combat-sim/`, `data/bestiary.json`, `playtest/v0.32/` | `tools/combat-sim/` | `npm test` |
| `tools/screens/`, `app/src/router.ts` | `tools/screens/` | `npm test` |
| `tools/print/`, `tools/importer/src/gameset/books.ts`, `data/gamesets/`, `rules/`, `docs/lore/` | `tools/print/` | `npm test` |

- Run the packages in parallel Bash calls. If `node_modules` is missing, run `npm ci` first (the guard, the rules check
  and the simulator have no dependencies). If `npm ci` fails with ENOTEMPTY, delete `node_modules` and retry.
- After a change to a GameSet's settings files, publish a patch first ("To change a settings file" in
  `tools/importer/README.md`). Then, and after a change to `data/adventures/` or `data/maps/`, run `node tools/gameset-guard/shipped.mjs` from the
  repo root first and commit what it generates. The guard fails until you do.
- **A pass counts until a file that row covers changes.** Don't run it again before then. While you fix a failure, rerun
  only what failed, then the whole row once at the end.
- **Windows:** run Vitest from a path that starts with an **uppercase** drive letter (`C:\…`). From a lowercase one, every
  test file that imports a local module fails with "Cannot read properties of undefined (reading 'config')". That error
  means the path, not the test.
- For `infra/lib/data-stack.ts` or `auth-stack.ts`, read the diff output and stop if anything says **replace** on the table
  or the user pool.
