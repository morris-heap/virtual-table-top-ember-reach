// Every picture an empty stage can show ships with the app (VTTER-260). Here because the app's own tests can't read files.
import { existsSync } from 'node:fs'
import { expect, it } from 'vitest'
import { DEFAULT_EMPTY_STAGE, emptyStageOf } from '../../app/src/engine/emptyStage.ts'
import shipped from '../../data/gamesets/shipped.json'

it("the app's own logo and every GameSet's are files in app/public", () => {
  for (const { logo: { image } } of [DEFAULT_EMPTY_STAGE, ...Object.keys(shipped.gameSets).map(emptyStageOf)]) {
    expect(existsSync(new URL(`../../app/public/${image}`, import.meta.url)), image).toBe(true)
  }
})
