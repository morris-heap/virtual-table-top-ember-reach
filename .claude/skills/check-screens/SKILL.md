---
name: check-screens
description: Check what a change does to the app's screens before it ships. Runs the branch on this machine, signs in as the GM, a player and a visitor, compares every screen with main, and judges whether each change was wanted or something was removed by mistake, and why. Use when the user types "check-screens" or "cs", asks what changed on screen or whether anything went missing, or before shipping anything that touches app/, api/ or data/.
argument-hint: "[VTTER-<n> | nothing for the current branch]"
---

# /check-screens: what did this change do to the screens?

Compares every screen of this branch with the version of `main` it started from, as the GM, a player and a visitor. How it
works and what it can't see: [tools/screens/README.md](../../../tools/screens/README.md).

## 1. Run it

```bash
git fetch -q origin main && cd tools/screens && node check.mjs
```

It takes about 15 seconds and pictures everything, so there is nothing to choose. If it asks for packages, run `npm ci`
where it says. **A result counts until the code changes**, so don't run it twice on the same code.

`0 not the same` is the whole answer: say so in one line and stop.

## 2. Judge each change

Know what the change was meant to do first: the Jira item, or what the user asked for. Then go through the report.

- **Look at the before-and-after picture** of each changed screen. When many screens changed in the same way (a color, the top
  bar), look at two or three and say so.
- **Look at new screens too**, in `out/after/pictures/`.
- **Check both sides of the table.** A GM-facing change should leave the player's screens alone, and the other way
  round. Anything GM-only that now shows on a player's screen blocks shipping.

- **A change in looks alone that nothing in the diff explains:** run the check once more. If it doesn't come back, it was the
  browser, so leave it out.

Give each one a verdict:

| Verdict | When |
|---|---|
| **Wanted** | The work asked for it, and it looks right |
| **Side effect** | Nobody asked for it, but it does no harm. Say what caused it |
| **Problem** | Something went that nobody asked to remove, a screen is `GONE` or `FAILED`, there is a new page error, or it looks broken: cut off, overlapping, unreadable, empty |

**Every line under `Removed` needs a reason.** Reworded or moved is fine if its replacement is under `Added`. Otherwise
find the cause in `git diff origin/main...HEAD` and name the file and line. If you can't tell whether a removal was
meant, it is a Problem, and the user decides.

## 3. Report

Lead with the verdict: safe to ship, or what isn't. Then one line per change, Problems first, each with its screen, whose
view it is, what happened and why. Show the user the pictures of the Problems and of the biggest wanted change. Name
the screens in the app's own words, not file names.

Fix a Problem that is clearly a mistake in this change, then run the check again. Ask about the rest.

## 4. Save the accepted pictures

Only once the user has accepted the changes (approving `/close-work`'s plan counts), and before the commit:

```bash
cd tools/screens && node check.mjs --save
```

It updates `docs/screens/`, the folder of how every screen looks, and only the pictures that changed. Commit them with the change, so the
pull request shows them too. Never save to make a difference go away: a saved picture means someone said yes to it.
