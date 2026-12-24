// The built-in adventures ship ready to run (VTTER-226): a GM changes nothing before play. Every scene has a stage item that is
// really there, everyone in the cast has a face, and what a map places is in the adventure. These read the real files.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseAdventure, type AdventureDraft } from '../src/adventure.ts'
import { builtInImage, BUILT_IN_IDS, findBuiltIn, type BuiltInAdventure } from '../src/built-in.ts'
import { builtInMapDraft, findBuiltInMap } from '../src/built-in-map.ts'
import { builtInPortrait } from '../src/cast-portrait.ts'
import { parseMap } from '../src/map.ts'

const shipped = (path: string) => new URL(`../../app/public/${path}`, import.meta.url)
const all = BUILT_IN_IDS.map(id => [id, findBuiltIn(id)!] as const)
const scenes = all.flatMap(([id, a]) => a.scenes.map(s => [`${id}: ${s.title}`, a, s] as const))

/** The map a scene stages, or undefined when it stages something else. */
const mapOf = (s: AdventureDraft['scenes'][number]) => (s.stage.kind === 'map' ? findBuiltInMap(s.stage.map.id) : undefined)

function expectImage(a: BuiltInAdventure, imageId: string) {
  const path = builtInImage(a, imageId)
  expect(path, imageId).not.toBeNull()
  expect(existsSync(shipped(path!)), path!).toBe(true)
}

describe.each(all)('%s', (_, a) => {
  it('has a poster that exists, if it names one (VTTER-320)', () => {
    if (a.poster !== undefined) expectImage(a, a.poster)
  })
})

describe.each(scenes)('%s', (_, a, s) => {
  it('has a stage item that resolves: a built-in map that parses, or images that exist', () => {
    switch (s.stage.kind) {
      case 'map': {
        expect(s.stage.map.source).toBe('builtin')
        const map = mapOf(s)
        expect(map).toBeDefined()
        expect(() => parseMap(builtInMapDraft(map!))).not.toThrow()
        break
      }
      case 'image': return expectImage(a, s.stage.imageId)
      case 'slides': return s.stage.imageIds.forEach(id => expectImage(a, id))
      default: expect.fail('nothing is on the stage')
    }
  })

  it('has text to read aloud, and notes for the GM', () => {
    expect(s.readAloud.trim()).not.toBe('')
    expect(s.gmNotes.trim()).not.toBe('')
  })

  it('has a map that says where the party starts and places enough of each foe', () => {
    const map = mapOf(s)
    if (!map) return
    expect(map.objects.some(o => o.type === 'start')).toBe(true)
    const placed = map.objects.flatMap(o => (o.ref?.foe ? [o.ref.foe] : []))
    for (const f of s.enemies) expect(placed.filter(x => x === f.id).length, f.id).toBeGreaterThanOrEqual(f.count)
    // A token of someone the adventure doesn't have would have no name, no stat block and no face.
    for (const id of placed) expect(a.enemies.map(e => e.id)).toContain(id)
    for (const o of map.objects) if (o.ref?.npc) expect(s.npcs).toContain(o.ref.npc)
  })
})

describe.each(all)('the built-in %s', (_, a) => {
  it("holds to the rules an author's own adventure does", () => {
    const parsed = parseAdventure({ ...a, visibility: 'private' })
    expect(parsed.scenes).toEqual(a.scenes)
  })

  it('has a face for every foe and NPC, small enough to load at the table', () => {
    const refs = [...a.enemies.map(e => ({ list: 'enemies' as const, id: e.id })), ...a.npcs.map(n => ({ list: 'npcs' as const, id: n.id }))]
    for (const ref of refs) {
      const path = builtInPortrait(a, ref)
      expect(path, ref.id).not.toBeNull()
      expect(statSync(shipped(path!)).size, path!).toBeLessThan(200 * 1024)
    }
  })
})

describe('The Pocketwarden in the app and on paper', () => {
  // The packet and the app are one adventure, so a table that prints one and plays the other must hear the same words.
  const packet = readFileSync(new URL('../../playtest/v0.32/pocketwarden.md', import.meta.url), 'utf8').replace(/^> ?/gm, '').replace(/\s+/g, ' ')

  it.each(findBuiltIn('pocketwarden')!.scenes.map(s => [s.title, s.readAloud] as const))('%s: reads out what the packet does', (_, readAloud) => {
    for (const paragraph of readAloud.split('\n\n')) expect(packet).toContain(paragraph)
  })
})
