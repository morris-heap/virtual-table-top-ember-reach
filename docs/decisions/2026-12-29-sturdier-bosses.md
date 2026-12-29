### 2026-12-29 — Sturdier Bosses (VTTER-371)

**In short:** Core rules **v0.50**, GM guide **v0.20**. A Boss is **Tough**: it takes half damage until a hero uses its counter. It attacks once a turn,
has 55 Grit for each hero at levels 1 and 2 and 80 from level 3, and a fight with one lasts 4 to 5 rounds.

**Decision:** Cameron approved points 1 to 7 on 2026-12-29.

1. **Tough.** A Boss takes **half damage**, rounded down, until a hero **uses its counter**. Knowing the counter isn't enough.
2. Once it is used, the Boss takes **full damage for the rest of the fight**.
3. Before that, only an **all in** or a **crew all in** deals full damage. A critical is halved like any other hit.
4. **The GM tells the table** the first time damage is halved, as a hint.
5. **One attack a turn** for a Boss. The Pocketwarden had two.
6. **Boss Grit** is **55** for each hero at levels 1 and 2, and **80** for each from level 3.
7. The four Bosses, written for four heroes:

| Boss | Grit | Damage |
|---|---|---|
| The Pocketwarden | 105 → **220** | 2d8 + 2 → **3d8**, and his big attack 3d8 + 2 → **4d8** |
| Queen of the Upside Lake | 65 → **320** | 2d6 + 1 → **3d8 + 2** |
| The Unraveler | 90 → **320** | 3d8 + 3 |
| The Sore Loser | 100 → **320** | 3d8 + 4 |

**In the app:**

8. Every source of damage is halved: attacks, spells, Sparks, talents, fire and the heart. A roll's card says *Tough*, so the hint gives itself. What
   the counter is stays the GM's alone until shown.
9. Shaking the Pocketwarden ends it by itself. For any other counter the GM presses *Counter used*.
10. A Boss with no counter written isn't Tough, because nothing could end it.
11. Bosses are written for four. Before a Boss is hurt, the GM can size its Grit for one more character, or one fewer.
12. All of it is the GameSet's. A GameSet with no such rule has none of this.

**Why:** the Pocketwarden fell in 1.7 to 1.9 rounds, too soon to study him, upend him or plan around his big attack. The combat simulator
([report](../../tools/combat-sim/results/2026-12-29-sturdier-bosses.md)), 2,500 fights a row, a level 1 party of four, with a Flamekeeper / without:

| Version | Rounds | Party Grit lost | Fights with a Down |
|---|---:|---:|---:|
| Before | 1.9 / 1.7 | 50% / 56% | 4% / 8% |
| Grit alone (400) | 5.3 / 4.7 | 63% / 85% | 4% / 12% |
| **Tough, Grit 220** | **5.1 / 4.7** | **58% / 83%** | **4% / 12%** |
| The same, with 3 clues found before the fight | 3.9 / 3.5 | 51% / 62% | |
| The same, counter never found | 5.3 / 4.8 | 61% / 85% | |

Grit alone lasts as long, but gives no reason to look for the counter. When criticals got past it too, a gambled red chip paid the way round the
counter and studying was wasted. From level 3 the heroes are estimates.

**Worked example:** a hit for 13 on a Tough Boss deals 6. A critical for 26 deals 13. Once he is shaken they deal 13 and 26.

**Affects:** `rules/core-rules.md` §6.2, §6.4, §6.7, §6.12, §6.14 and its open questions, `rules/gm-guide.md` §2.1, §2.3, §3 and §5, `rules/quickstart.md`, `playtest/v0.32/`, `README.md`,
`CLAUDE.md`, `data/bestiary.json`, `data/adventures/pocketwarden.json`, `data/maps/brindlecross-heart-cavern.json`, `data/gamesets/emberreach/` (`combat.json`, `library.json`,
`migrations.json`, version 0.35.49), `tools/importer/`, `tools/combat-sim/`.

**Replaces:** the Grit, damage and two attacks of [the Pocketwarden's numbers](2026-12-15-pocketwarden-inside-out.md), whose open question about a longer phase 2 is settled: it lasts
about 2.5 rounds.
