// The 3D scenes a front page can play behind its words (VTTER-321). A GameSet picks one by its id in about.json
// (`landing.dive.scene`). Each loads on demand, so a page that has none never downloads one.
import type { SceneId } from '../engine/about.ts'

export interface SceneOptions {
  /** Loads the smaller pictures and draws fewer things. */
  phone?: boolean
  /** Called as each part of the scene is ready to draw. */
  onReady?: (part: string) => void
}

export interface FrontScene {
  /** Fits the drawing to the canvas. `pixels` is the most it may draw in one frame. */
  size(width: number, height: number, pixels?: number): void
  /** Draws the scene at a point on its way, 0 to 10, and a time in seconds. */
  render(at: number, clock: number, options?: { still?: boolean }): void
  /** Settles when the whole scene is loaded. */
  all: Promise<void>
  ready: Record<string, boolean>
  /** Draws at a share of the full size, 0.5 to 1. */
  quality(share: number): void
  /** True while something plays by itself, whatever the scroll does. */
  readonly busy: boolean
  /** Frees the graphics chip. The scene can't be drawn again. */
  stop(): void
}

export interface FrontSound {
  /** Turns the sound on or off, and says which it is now. */
  toggle(): boolean
  /** Says where on the way down the page is, which sets what is heard. */
  at(at: number): void
  stop(): void
}

export interface SceneDef {
  /** The picture shown until the scene can be drawn, and all there is where it can't be. */
  poster: { wide: string; tall: string }
  /** The points on the way worth a still picture, for someone who asked for less motion. */
  stills: number[]
  /** The part to wait for before the scene replaces the poster. */
  first: string
  load(): Promise<(canvas: HTMLCanvasElement, options: SceneOptions) => Promise<FrontScene>>
  loadSound(): Promise<() => FrontSound>
  /** Who to thank, where a licence asks for it. */
  credits: { label: string; by: { name: string; href?: string; licence?: { name: string; href: string } }[] }
}

const SEA = `${import.meta.env.BASE_URL}landing/sea-dive/`

export const SCENES: Record<SceneId, SceneDef> = {
  'sea-dive': {
    poster: { wide: `${SEA}poster.webp`, tall: `${SEA}poster-phone.webp` },
    stills: [0, 2, 3.2, 6.6, 8, 10],
    first: 'above',
    load: () => import('./seaDive.js').then(m => m.createDive),
    loadSound: () => import('./seaSound.js').then(m => m.createSound),
    credits: {
      label: 'Sea recordings',
      by: [
        {
          name: 'Luftrum',
          href: 'https://freesound.org/people/Luftrum/sounds/48412/',
          licence: { name: 'CC BY 4.0, edited', href: 'https://creativecommons.org/licenses/by/4.0/' },
        },
        { name: 'Falcet' },
        { name: 'gluckose' },
      ],
    },
  },
}
