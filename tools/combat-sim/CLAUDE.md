# Combat simulator (`/tools/combat-sim`)

*Claude Code loads this file when it works with files in this folder. The rules for the whole repo are in the root
[CLAUDE.md](../../CLAUDE.md).*

An internal design tool; nothing it makes ships to players. It plays level 1 Emberreach fights with the v0.30 heroes
against `data/bestiary.json` under rule variants, and reports hit rates, rounds, damage taken, cards, combos, chips and
Dread, for single fights and whole adventures. See [tools/combat-sim/README.md](../../tools/combat-sim/README.md), including
what it leaves out (movement, most scene mechanics, a cleverer GM: VTTER-205).

- Commands (run in `tools/combat-sim/`, Node 23.6+, no dependencies): `npm test`, `npm run sim -- --help`.
  `.github/workflows/combat-sim.yml` runs the tests on pull requests.
- It models core rules **v0.50** by default (chips by colour, Tough Bosses) and keeps **v0.49**, **v0.35**, **v0.32**, **v0.31**'s foe groups and **v0.30** as variants. v0.51 only widens Taunt, which it doesn't play.
  `test/fingerprint.ts` pins the v0.30 results, so a later change that moves them touched v0.30.
- Use it to **show the math** for balance proposals (`--foes` tries new foe numbers before they go into `/data`). Its
  `heroes.v0.30.json` must match `playtest/v0.32/heroes.md` (`test/heroes.test.ts` checks it), and its rules must match
  `rules/core-rules.md` §6: update it in the same change as a combat rule.
