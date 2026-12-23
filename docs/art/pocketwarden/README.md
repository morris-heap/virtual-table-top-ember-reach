# The Pocketwarden's pictures

The portraits and scene images of the built-in adventure *The Pocketwarden* (VTTER-226). [draw.mjs](draw.mjs) draws every one.

**Source and licence, the same for every file below:** original art made for Emberreach on 2026-12-22 by Claude (Anthropic),
at Cameron Morris's request. Each picture is drawn from shapes written out in `draw.mjs`. No photo, font, stock art, texture pack or
image generator was used, and nothing was copied from another game or artist. There is no third-party licence to keep to or
credit to give, so they ship under the same terms as the rest of this repo.

| File | Shows | Used by |
|---|---|---|
| `app/public/portraits/pocketwarden/pocketwarden.webp` | Warden Hollis, the Pocketwarden | Foe `pocketwarden` |
| `app/public/portraits/pocketwarden/oswin.webp` | Oswin, holding what hangs round his neck | NPC `oswin` |
| `app/public/portraits/pocketwarden/maren.webp` | Elder Maren with the Wayflame, which leans down | NPC `maren` |
| `app/public/portraits/pocketwarden/children.webp` | Two of the village children | NPC `children` |
| `app/public/portraits/pocketwarden/grubbin.webp` | A Grubbin | Foe `grubbin` |
| `app/public/portraits/pocketwarden/bloatmice.webp` | A Bloatmice swarm | Foe `bloatmice` |
| `app/public/portraits/pocketwarden/man-in-a-long-coat.webp` | The Mistmimic in Hollis's shape: his drawing, with nothing in its pockets | Foe `mistmimic` |
| `app/public/portraits/pocketwarden/unwoken-sentry.webp` | The Unwoken Sentry | Foe `unwoken-sentry` |
| `app/public/scenes/pocketwarden/caught-in-the-drift.webp` | The island, its wake and the Hammerhail | Scene 0 |
| `app/public/scenes/pocketwarden/cold-village.webp` | Brindlecross and its shrine under snow | Scene 1 |

**Draw them again** (needs Node and Playwright with its Chromium; add names to draw only those):

```
NODE_PATH=$(npm root -g) node docs/art/pocketwarden/draw.mjs oswin cold-village
```

**Replacing one with other art:** keep the file name, keep it under 200 KB, and change its row here to say who made it, where it came from
and what licence lets us ship it. A picture may be seen by a player as soon as the GM shows it, so keep secrets out of it: Oswin's
Tether stays inside his hand. A file's name reaches the player too, which is why the Mistmimic's is what it looks like.
