# Resolving a rebase conflict

Used by `/fix-conflicts` and `/close-work`. `WT` is the worktree the rebase runs in. Set it again in each Bash call.

Resolve the mechanical conflicts, and stop on any that needs a person to decide which version is right. A wrong
resolution silently reverts someone else's work, and the checks won't catch it because the file is self-consistent
either way. So read both sides of every conflict before you choose.

List what conflicted before touching anything:

```bash
git -C "$WT" diff --name-only --diff-filter=U
```

## Resolve these yourself

**Both sides appended to a list or log.** Keep both entries, in the file's own order:

- `docs/decisions.md` — both added a table row. Keep both rows, **newest first**, and make sure both files in
  `docs/decisions/` exist. Never drop one: each records an approval that happened.
- `docs/adr/` — if both branches claimed the same ADR number, renumber **yours** to the next free one
  (check `origin/main`, not the local branch) and update every link to it.
- `README.md`, `*/README.md`, `CLAUDE.md` and `MEMORY.md` tables, lists and links — keep both sides.
- `data/*.json` and `data/gamesets/` — both added different keys or entries. Keep all of them.
- *Open questions* in `rules/core-rules.md` — if one side removed a question and the other edited it,
  the removal wins: it was settled, and the decision entry says so.

**A lockfile** (`package-lock.json`). Never hand-merge it: the resolution has to come from
`package.json`, not from reconciling two generated files. Take `origin/main`'s copy as the base and
regenerate on top of it, so any dependency your branch added is re-applied:

```bash
git -C "$WT" checkout --ours -- <pkg>/package-lock.json
cd "$WT/<pkg>" && npm install --package-lock-only && npm ci
```

**During a rebase the sides are inverted** (verified): `--ours` is `origin/main`, the branch being
replayed **onto**, and `--theirs` is your own commit. This is the opposite of a merge, so reaching for
`--theirs` here would silently discard everything `main` gained. `npm ci` at the end proves the
regenerated lockfile still installs.

**A generated file** (`data/gamesets/shipped.json`, `built-ins.json`, `built-in-maps.json`, `fights.json`). Resolve the source files, then run
`node tools/gameset-guard/shipped.mjs` instead of merging the generated ones.

**A GameSet version that both sides published** (`data/gamesets/<id>/versions/`, `versions.lock.json`). Keep `main`'s file and
its lock entry, merge the settings files and the draft, then publish yours again as the next patch ("To change a settings
file" in `tools/importer/README.md`). Never edit a published file.

**An import block, or two functions added to the same file in different places.** Keep both sides.

## Stop and ask on these

- **Any game number** that both sides changed — in `data/`, `rules/`, `sheets/` or a table in
  `README.md`. Which number is right is a rules decision, and it may be covered by a locked entry in
  `docs/decisions.md` that one of the branches predates.
- **The same rules sentence** rewritten on both sides.
- **`infra/lib/*.ts`** — anything where both sides touched a construct. Resolving this wrong can
  replace the table or the user pool. Edit infra files in place, and never reconstruct one from a
  remembered copy.
- **The same function body** changed on both sides, where keeping both is not possible.
- **Anything you cannot explain in one sentence.** If the resolution needs a guess about intent, it
  is not mechanical.

When you stop: `git -C "$WT" rebase --abort`, so the branch is exactly as it was. Then report which
files conflicted, what each side did, and what you would need to know to resolve it. Never resolve a
rules conflict by picking the side that makes the tests pass.

## After resolving

1. `git -C "$WT" add <resolved files>` and `git -C "$WT" rebase --continue`.
2. Search for leftover `^<<<<<<<` and `^>>>>>>>` markers outside `node_modules` and `.git`.
3. **Run every check for every package the branch touches** ([checks.md](../close-work/checks.md)). The rebase changed the
   files, so earlier passes no longer count: a textually clean merge can still be semantically broken.
4. **Run the rules ripple check** (`/close-work` §1) if `rules/`, `sheets/`, `data/` or `docs/decisions.md` was
   among the conflicted files. This is where a bad resolution shows up — a number that now disagrees
   across files.
5. **Show what you resolved** and how. In `/close-work`, put it in the plan, or in its own short report if the plan was
   already approved: that approval didn't cover resolving a conflict.
6. Push with `--force-with-lease` (a rebase rewrites history), never plain `--force`.

## Re-arming auto-merge

A conflict **disarms** GitHub's auto-merge. If the PR had it on, it must be turned back on after the
push, and only once the checks above pass:

```bash
gh pr merge <n> --auto --squash
```

**Only arm it when a check is still pending.** If CI has already gone green, `--auto` merges
immediately rather than queuing, which deploys — so that is the user's call, not a step to take
unasked. Say that the PR is ready and let them decide.
