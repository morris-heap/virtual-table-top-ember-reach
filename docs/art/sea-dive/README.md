# The front page's sea dive

The 3D scene behind the landing page (VTTER-321), `sea-dive` in `app/src/front/scenes.ts`. Everything is in
`app/public/landing/sea-dive/`.

**Models and pictures:** made for this app in December 2026 by Claude, at Cameron Morris's request: modelled, painted and baked with
Blender scripts, so no model, texture or picture comes from anyone else. The ship, the skeleton captain, the figurehead and
the flag are our own designs. The two posters are pictures of the scene itself.

**Music:** `m_*.mp3` are original, made in code. So is the leviathan's `s_call.mp3`.

**Sea sounds:** `s_waves.mp3`, `s_roar.mp3`, `s_under.mp3` and `s_splash.mp3` are cut and edited from three recordings:

| Recording | By | Licence |
|---|---|---|
| [Waves](https://freesound.org/people/Luftrum/sounds/48412/) | Luftrum | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). **The page must keep the credit** (`credits` in `scenes.ts`) |
| Boat | Falcet | CC0 |
| Stream | gluckose | CC0 |

**The headings' font** is Alegreya (`app/src/front/alegreya-latin-800-normal.woff2`), under the
[SIL Open Font License 1.1](https://openfontlicense.org/).

## The packs

A `.pack` file is several files in one, so a stage of the scene is one download: a 4-byte length (little-endian), JSON of each
file's name and size, then the files. `base` is shared, `above`, `fall` and `deep` are the three stages, and `-small` ones hold
the smaller pictures for phones. `-models` holds a stage's models: GLB files whose numbers are stored as differences and then
gzipped, which `unslim` in `seaDive.js` undoes.

## The budget

Every round of polish made the first version slower, so measure after any addition:

| | Phone | Computer |
|---|---|---|
| Downloaded before the scene shows | 2.7 MB | 4.4 MB |
| The whole scene | 5.9 MB | 10.1 MB |
| Most pixels drawn in a frame | 720,000 | 1,500,000 |

At most about 430,000 triangles in a frame, and nothing uploaded to the graphics chip while scrolling. Music and sounds are
3.6 MB, downloaded only when someone turns the sound on.
