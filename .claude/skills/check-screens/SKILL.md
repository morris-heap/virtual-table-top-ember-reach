---
name: check-screens
description: Check that the features a change adds or removes are accounted for on the app's screens, and that nothing else broke or went missing, before it ships. Runs the branch on this machine as the GM, a player and a visitor, compares every screen with main, and says why. Skips itself when nothing can show on the website. Use when the user types "check-screens" or "cs", asks what changed on screen or whether anything went missing, or before shipping anything that touches app/, api/ or data/.
argument-hint: "[VTTER-<n> | nothing for the current branch]"
---

# /check-screens: what did this change do to the screens?

Answers two questions: **is every feature this work adds or removes accounted for on screen, and did the change break or
drop anything else?** It compares every screen of this branch with the version of `main` it started from, as the GM, a
player and a visitor. How it works and what it can't see:
[tools/screens/README.md](../../../tools/screens/README.md).

## 1. Run it

**First, make sure each feature has a picture.** List what the work adds, changes and removes on screen, from the Jira item or
what the user asked for. For one that no line in `tools/screens/screens.mjs` shows, such as a dialog or a tab, add a line
(`click` names the buttons to press). If it needs data to show, add that to `seed.mjs`. The check pictures `main` with the same
lines, so the feature also gets a picture of how the app looks without it. Skip this when the work has nothing to see.

```bash
git fetch -q origin main && cd tools/screens && node check.mjs
```

The script decides whether there is anything to look at, so don't guess. If it asks for packages, run `npm ci` where it
says. **A result counts until the code changes**, so don't run it twice on the same code.

**Stop here, with one line, when it says:**

- `Nothing to check`: the branch changes nothing a screen is made from: only tests, docs, infra or tools, say. It takes no
  pictures.
- `0 not the same`: the code changed but no screen did. If the work was meant to show on screen, that is a Problem: its
  feature isn't there. Otherwise there is nothing to review.

## 2. Judge what changed

**First, the features.** Find each one in the report, for the right people (GM, player or both). One that isn't there is a
Problem. If no picture can show it, such as live updates, say so.

**Then, everything else in the report.** Read the `Removed` and `Added` lines first: they are cheap and usually enough.

- **Every `Removed` line needs a reason.** The work asked for it, or its replacement is under `Added`. Otherwise find the
  cause in `git diff origin/main` and name the file and line. If you can't tell whether it was meant, the user decides.
- **Open a before-and-after picture** for each feature, and wherever the words don't explain the change. When many screens
  changed in the same way, open two or three and say so. A new screen's picture is in `out/after/pictures/`.
- **GM-only things on a player's screen** block shipping.
- **A change in looks alone that nothing in the diff explains:** run the check once more. If it doesn't come back, it was the
  browser, so leave it out.

| Verdict | When |
|---|---|
| **Wanted** | The work asked for it, and it looks right |
| **Side effect** | Nobody asked for it, but it does no harm. Say what caused it |
| **Problem** | A feature is missing, something was dropped that nobody asked to remove, a screen is `GONE` or `FAILED`, there is a new page error, or it looks broken: cut off, overlapping, unreadable, empty |

## 3. Report

Lead with the verdict: safe to ship, or what isn't. Then the features, each accounted for or not. Then one line for each
other change, Problems first, with its screen, whose view it is, what happened and why. Show the user the pictures of the
Problems and of the biggest wanted change. Name the screens in the app's own words, not file names.

Fix a Problem that is clearly a mistake in this change, then run the check again. Ask about the rest.

## 4. Save the accepted pictures

Only once the user has accepted the changes (approving `/close-work`'s plan counts), and before the commit:

```bash
cd tools/screens && node check.mjs --save
```

It updates `docs/screens/`, the folder of how every screen looks, and only the pictures that changed. Commit them with
the change, so the pull request shows them too. Never save to make a difference go away: a saved picture means someone said yes to it.
