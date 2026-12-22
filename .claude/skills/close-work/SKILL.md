---
name: close-work
description: Close out a VTTER work item. Runs the CLAUDE.md checks for the packages it touched, commits, rebases on origin/main, pushes, opens the PR, moves the Jira item to In Review, and removes the worktree. After the PR is merged, a second run tidies up and moves the item to Done. Use when the user types "close-work" or "cw", or asks to ship, close out or wrap up a work item.
argument-hint: "[VTTER-<n>]"
---

# /close-work: close out a VTTER work item

The counterpart to `/start-work`: confirm the work is complete, ship it (commit, push, PR, Jira), then tidy the repo.

Pushing, opening a PR, commenting in Jira, and deleting a worktree all reach outside this machine or
can't be undone. So **gather everything first, show one plan, and act only after the user approves
it.** Running `/close-work` counts as asking for a commit and a PR, but not as approval of the plan.
**Never merge the PR.** Merging to `main` deploys the app to Cloudflare and the API to AWS, so the user
merges it.

Jira: `cloudId` is `morris-heap.atlassian.net`, and the project is **VTTER**.
Workflow: To Do / Backlog → In Progress → In Review → Done.

## 0. Locate the work

```bash
MAIN=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
git worktree list
```

- **Key.** Use the one in `$ARGUMENTS`. Otherwise take it from the current branch name (`VTTER-<n>-…`).
  If there's neither, ask.
- **Worktree.** Find the entry whose branch starts with `VTTER-<n>-`. Usually that's `$MAIN/.claude/worktrees/<branch>`.
  Set `WT` to it and `BRANCH` to its branch. Run every git command as `git -C "$WT" …`, because the shell's
  working directory can reset between calls, and shell variables reset too. Start each block by setting them again.
- **No worktree, but a `VTTER-<n>-*` branch is checked out in the main checkout.** Use `WT=$MAIN`.
  Skip removing the worktree, and at the end leave the main checkout where it is.
- **Work done directly on `main`, with no branch.** Other sessions may be using the main checkout,
  so don't switch it. Put "create branch `VTTER-<n>-<slug>` from `origin/main` and carry the changes over"
  in the plan, and ask before you do it.

Then check the PR: `gh pr list --head "$BRANCH" --state all --json number,state,url,title`.

| PR state | Mode |
|---|---|
| None, or open | **Ship**: steps 1 to 3 |
| Merged | **Tidy**: step 4 only |
| Closed, not merged | Stop and ask whether to reopen it, open a new one, or abandon the work |

## 1. Gather (read-only)

Nothing in this step writes anything.

**What changed.** Run `git -C "$WT" fetch origin main`, then
`git -C "$WT" diff --stat origin/main...HEAD` and `git -C "$WT" status -s`. Sort each uncommitted change:

- Belongs in the PR: anything made for this work item.
- Doesn't belong: unrelated edits, scratch files, `cdk.out/`, and `dist/`. List them and ask what to do.
  Never commit `.env`, `.claude/settings.local.json`, or anything holding a token or key.
  `git -C "$WT" check-ignore -v .env` must print a `.gitignore` line.

**Checks.** Run the rows of [checks.md](checks.md) that match what the branch touches, in `$WT`. A pass from earlier in this
session still counts if nothing that row covers has changed since. A failing check blocks shipping: fix it, or report it and
stop.

**Screens.** Run `/check-screens` through its step 3. It stops at once when nothing in the change can show on a screen.
Put its verdict in the plan. A Problem blocks shipping like a failing check. Its result counts until the code changes.

**Rules ripple check.** When `rules/`, `sheets/`, `data/`, or `docs/decisions.md` changed, check these
(CLAUDE.md › How we establish rules):

- A new or changed rule has a dated file in `docs/decisions/` and a row at the top of `docs/decisions.md`, in the same branch.
- The numbers agree everywhere `/change-rule` §4 lists. Grep for each number that changed.
- The rules file's version in its title went up by a minor step for a batch of rule changes, and the decision entry mentions it.
- A question that's now decided has been removed from *Open questions*.

Report every gap. Fix the mechanical ones (a number missed in one place). For a rule that was never
approved or logged, ask rather than writing the decision yourself.

**Self-review.** Read the full diff (`origin/main...HEAD` plus uncommitted changes) as a reviewer would. Look for:
leftover debug code, a game's rules, names or numbers in shared code or as new keys in a shared `data/*.json` file (they
belong in `data/gamesets/<id>/`), a new DynamoDB or S3 call in an `api/src/*-store.ts` or `store.ts` with no matching IAM
action in `infra/lib/api-stack.ts`, an owner id taken from the request instead of the token `sub`, and renamed CDK construct ids. Fix what you find, then run the affected checks again.

**Rebase.** Run `git -C "$WT" rev-list --left-right --count origin/main...HEAD`. If the branch is behind,
plan a rebase onto `origin/main` after the commit. If it was pushed before, the rebase needs
`git push --force-with-lease`, so say so in the plan.

**Jira.** Run `getJiraIssue` on the key. Note its status and summary, and whether the description has
acceptance criteria. Check each criterion against the diff, and mark any that aren't met.

## 2. Show the plan and wait

Show it once, briefly:

```
VTTER-<n> <summary>                 Jira: In Progress → In Review
Branch   VTTER-<n>-<slug>  (2 commits ahead, 0 behind origin/main)
Checks   app: test ✓ lint ✓ build ✓ · api: n/a · infra: n/a
Screens  3 changed, all wanted  (or the Problems; n/a if nothing on screen could change)
Ripple   ✓  (or the gaps)
AC       3/3 met  (or which aren't)
Commit   "VTTER-<n>: <imperative subject>"  — files: …
Leave out  <files and why>, or none
PR       new: "VTTER-<n>: <subject>" → main   (or: update #12)
Worktree remove after push  (the branch stays on GitHub until the merge; /start-work VTTER-<n> resumes it)
```

Then wait for approval. If anything failed (a check, the ripple check, an unmet criterion), say so at the top,
and don't offer to ship until it's fixed or the user explicitly accepts it.

## 3. Act (only after approval)

1. **Commit** the agreed files. If any screen changed, save the accepted pictures first (`/check-screens` step 4) and include them. Write the message in the imperative, as `VTTER-<n>: <subject>`. If rules changed,
   say which in the body (for example "Rebalance Rifter Grit to 8 + 3/level"). End with the attribution line from
   the system reminder. Use a heredoc for the message.
2. **Rebase** onto `origin/main` if it's behind. On a conflict, go to
   [conflicts.md](../fix-conflicts/conflicts.md). A rebase that brought in new commits changes the files, so run the checks again, the screens included.
3. **Push:** `git -C "$WT" push -u origin "$BRANCH"`. Use `--force-with-lease` only when the plan said to.
4. **PR.** If there's none yet, run `gh pr create --base main --head "$BRANCH" --title "VTTER-<n>: <subject>"` with a
   body that has these parts: *Summary* (what and why), *Rules changed* (or "none"), *Checks* (what ran and passed),
   a *Jira* link `https://morris-heap.atlassian.net/browse/VTTER-<n>`, and the PR attribution line.
   Mention that merging deploys. If a PR is already open, the push updates it. Only edit its body if the change makes it wrong.
5. **Jira.** Add a comment with the PR link and a one-line summary (`addOrEditJiraIssueComment`). Then move the item to
   **In Review** (`transitionJiraIssue` with `targetStatus: {name: "In Review"}`). Skip the move if it's already In Review
   or later.
6. **Remove the worktree** if the plan said to. First `ExitWorktree(action="keep")` if the session is inside it, then:
   ```bash
   git -C "$MAIN" worktree remove "$WT"     # refuses if anything is uncommitted, so leave that refusal in place
   ```
   Keep the local branch until the PR merges (tidy mode deletes it).

Report the commit, the PR link, the Jira status, and whether the worktree was removed.

## 4. Tidy mode (PR already merged)

No plan is needed beyond one line, because nothing here can lose work: the branch is merged. Running tidy mode is the
approval to delete that one branch, here and on GitHub.

1. If the worktree still exists: `ExitWorktree(action="keep")` if you're inside it, then `git -C "$MAIN" worktree remove "$WT"`.
   If it refuses because of uncommitted changes, show them and ask. They exist nowhere else.
2. `git -C "$MAIN" branch -d "$BRANCH"`. A squash merge makes `-d` refuse. Then check that the PR is merged
   (`gh pr view --json state`), and only then use `-D`.
3. **Delete the branch on GitHub**, if it's still there. Only when its tip is the commit that was merged:
   ```bash
   TIP=$(gh pr view <n> --json state,headRefOid --jq 'select(.state == "MERGED") | .headRefOid')
   git -C "$MAIN" ls-remote --heads origin "refs/heads/$BRANCH"     # nothing: already deleted, so go to step 4
   git -C "$MAIN" push --force-with-lease="refs/heads/$BRANCH:$TIP" origin ":refs/heads/$BRANCH"
   ```
   If `TIP` is empty, the PR isn't merged, so don't run the push. If the push is refused, the branch has commits that never
   reached `main`: show them and ask.
4. `git -C "$MAIN" fetch --prune origin`, and `git -C "$MAIN" worktree prune`.
5. **Look for other merged branches left on GitHub.** This lists those whose tip is exactly what was merged:
   ```bash
   comm -12 <(git -C "$MAIN" ls-remote --heads origin | sort) \
     <(gh pr list --state merged --limit 500 --json headRefName,headRefOid \
       --jq '.[] | "\(.headRefOid)\trefs/heads/\(.headRefName)"' | sort -u)
   ```
   Drop any branch that an open PR comes from or merges into (`gh pr list --json headRefName,baseRefName`). List the rest
   in the report and ask once whether to delete them, with the same push as step 3. Never delete them unasked: they belong
   to other work.
6. Move the Jira item to **Done** (`targetStatus: {name: "Done"}`) if it isn't already, and add a comment with the merged PR link.
7. Mention the deploy: `gh run list --branch main --limit 3`. Report it if a run failed. Don't fix it here.
8. **Prompt the user to run `/clear`.** End the report with one line, for example "VTTER-<n> is done: run `/clear`
   before the next ticket." Say it only here, once the PR is merged and the item is Done, not after In Review.
   You can't run `/clear` yourself.
