---
name: fix-conflicts
description: Fix merge conflicts on a pull request. Rebases the PR branch onto origin/main in a separate worktree (never the main checkout), resolves the mechanical conflicts and stops on the ones that need a decision, runs the CLAUDE.md checks, and pushes with --force-with-lease. Use when the user types "fix-conflicts" or "fc", asks to fix a PR's merge conflicts, or a PR shows CONFLICTING or DIRTY.
argument-hint: "[PR number or URL]"
---

# /fix-conflicts: resolve a pull request's merge conflicts

Pushing a rebased branch rewrites a remote branch, so confirm the PR with the user if the argument is unclear.

## Steps

1. **Find the PR.** `gh pr view <n> --json headRefName,baseRefName,state,mergeable,mergeStateStatus`.
   Stop if it isn't open. If `mergeable` is `MERGEABLE`, say so and stop.
2. **Check for existing work first.** Run `git worktree list` and `git fetch`. Another session may already
   have rebased this branch (look for a worktree on it, or one whose HEAD contains `origin/main`). Reuse it
   instead of repeating the work, and compare it with the remote branch. This user runs parallel sessions.
3. **Never touch the main checkout.** It may hold uncommitted work. Use a worktree:
   `git worktree add .claude/worktrees/fc-<n> -b fc-<n> origin/<headRefName>`.
4. **Rebase:** `git rebase origin/main`. Resolve each conflict by [conflicts.md](conflicts.md). It says which ones to merge
   yourself, which ones to stop and ask about (game numbers, rules text, infra), and what to do after resolving.
5. **Run the checks** in [checks.md](../close-work/checks.md) for the packages the PR touches.
6. **Push:** `git push --force-with-lease origin fc-<n>:<headRefName>`. Never plain `--force`.
7. **Confirm:** wait a few seconds, then `gh pr view <n> --json mergeable,mergeStateStatus`. `UNSTABLE` means
   CI is still running, which is fine.
8. **Tidy up** the worktree with `git worktree remove` once the push is confirmed, and report what conflicted
   and how it was resolved.
