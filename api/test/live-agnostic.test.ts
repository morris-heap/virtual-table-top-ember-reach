// Shared live-table code names no game's stats (GameSet alignment, 2026-12-18). A GameSet lists its live properties in
// data/gamesets/<id>/character.json, and the shared code reads only that list. This fails if a word from Emberreach's list
// shows up in the code (comments aside), as app/src/slice/gameset.test.ts does for the table engine.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { gameWordsIn } from './game-words.ts'

describe('shared live-table code', () => {
  for (const file of ['live.ts', 'live-props.ts', 'live-store.ts', 'write-back.ts', 'tokens.ts', 'live-pieces.ts', 'story.ts', 'scenes.ts']) {
    it(`${file} names none of Emberreach’s live properties`, () => {
      expect(gameWordsIn(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'))).toEqual([])
    })
  }

  it('would catch one', () => {
    expect(gameWordsIn('const x = h.grit + 1')).toContain('grit')
    expect(gameWordsIn('// grit in a comment is fine')).toEqual([])
  })
})
