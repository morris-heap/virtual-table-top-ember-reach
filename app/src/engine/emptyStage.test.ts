// What the stage shows while nothing is on it (VTTER-260): the GameSet's own, and the app's for whatever it leaves out.
import { describe, expect, it } from 'vitest'
import { backdropCss, DEFAULT_EMPTY_STAGE, emptyStageOf, readEmptyStage, registerEmptyStage } from './emptyStage.ts'

const logo = { image: 'gamesets/made-up/crab.svg', alt: 'A crab' }
const backdrop = { light: ['#ffffff'], dark: ['#000000', '#111111'] }

describe('the empty stage', () => {
  it("is the app's own for whatever a GameSet leaves out", () => {
    for (const [empty, want] of [
      [{ logo, backdrop }, { logo, backdrop }],
      [{ logo }, { ...DEFAULT_EMPTY_STAGE, logo }],
      [{ backdrop }, { ...DEFAULT_EMPTY_STAGE, backdrop }],
      [undefined, DEFAULT_EMPTY_STAGE],
    ] as const) {
      const remove = registerEmptyStage('made-up', { empty })
      expect(emptyStageOf('made-up')).toEqual(want)
      remove()
    }
    expect(emptyStageOf('made-up')).toEqual(DEFAULT_EMPTY_STAGE)
  })

  it('refuses what the app can\'t draw', () => {
    const refused = (empty: unknown) => () => readEmptyStage({ empty })
    for (const image of ['../secret.svg', '/logo.svg', 'https://example.com/a.svg', 'logo.exe', 3]) expect(refused({ logo: { ...logo, image } }), String(image)).toThrow(/image must be/)
    expect(refused({ logo: { ...logo, alt: ' ' } })).toThrow(/alt must say/)
    for (const light of [[], ['red'], ['url(x)'], Array(5).fill('#ffffff'), '#ffffff']) expect(refused({ backdrop: { ...backdrop, light } })).toThrow(/light must list/)
    expect(refused({ logos: logo })).toThrow(/unknown key "logos"/)
    expect(refused([])).toThrow(/must be an object/)
  })

  it('paints one colour plain, and more from the middle outward', () => {
    expect(backdropCss(['#ffffff'])).toBe('#ffffff')
    expect(backdropCss(['#ffffff', '#000000'])).toMatch(/^radial-gradient\(.*#ffffff, #000000\)$/)
  })
})
