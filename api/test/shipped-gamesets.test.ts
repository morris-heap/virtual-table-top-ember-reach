// Every shipped GameSet reaches the API through data/gamesets/shipped.json (VTTER-249), so no API file imports a game by
// name: its map rules, live properties and left-play causes all register from that one file.
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import shipped from '../../data/gamesets/shipped.json'
import { findGameSet } from '../src/gameset.ts'
import { leftPlayCauses } from '../src/left-play.ts'
import { liveDefinition } from '../src/live-props.ts'

type Entry = { map?: { id: string; properties: unknown[] }; character?: { live?: unknown; leftPlay?: { causes: { id: string }[] } } }
const SETS = shipped.gameSets as Record<string, Entry>
const FOLDERS = readdirSync(new URL('../../data/gamesets/', import.meta.url), { withFileTypes: true })
  .filter(d => d.isDirectory()).map(d => d.name).sort()

describe('the shipped GameSets', () => {
  it('are every GameSet folder, by id', () => {
    expect(Object.keys(SETS).sort()).toEqual(FOLDERS)
  })

  it('register their map rules, live properties and left-play causes', () => {
    let maps = 0
    for (const [id, entry] of Object.entries(SETS)) {
      if (entry.map) {
        maps++
        expect(findGameSet(id)?.properties).toEqual(entry.map.properties)
      } else {
        expect(findGameSet(id)).toBeUndefined()
      }
      if (entry.character?.live) expect(liveDefinition(id).gameSet).toBe(id)
      expect(leftPlayCauses(id)).toEqual(entry.character?.leftPlay?.causes.map(c => c.id) ?? [])
    }
    expect(maps).toBeGreaterThan(0)
  })
})
