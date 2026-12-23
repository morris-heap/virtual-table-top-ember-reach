// The live table page names no game's stats (GameSet alignment, 2026-12-18), as api/test/live-agnostic.test.ts checks
// for the API. A GameSet lists its live properties in data/gamesets/<id>/character.json, and the page reads only that list.
import { describe, expect, it } from 'vitest'
import { gameWordsIn } from '../../../api/test/game-words.ts'

const files = {
  ...import.meta.glob(['../LiveTable.tsx', '../PlaySheet.tsx', '../TokenActions.tsx', '../RollerTokens.tsx', '../useRollerTokens.ts', '../TableScreen.tsx', '../Rests.tsx', '../StoryPanel.tsx', '../ScenePanel.tsx', '../TablePanel.tsx', '../GmPanel.tsx', '../TableSheet.tsx'], { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob(['./live.ts', './playSheet.ts', './writeBack.ts', './tableScreen.ts', './sceneRun.ts', './story.ts'], { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>

describe('the live table page', () => {
  it('reads all eighteen files', () => {
    expect(Object.keys(files)).toHaveLength(18)
  })
  for (const [file, src] of Object.entries(files)) {
    it(`${file} names none of Emberreach’s live properties`, () => {
      expect(gameWordsIn(src)).toEqual([])
    })
  }
})
