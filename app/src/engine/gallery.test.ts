// Who the People button shows (VTTER-350).
import { describe, expect, it } from 'vitest'
import type { Game, LiveView } from '../api/types.ts'
import { galleryOf } from './gallery.ts'
import { withChanges } from './live.ts'

const NONE = { pieces: {}, fighters: {}, people: {} }
const game = { members: [{ character: { id: 'c1', name: 'Ash' } }] } as unknown as Game
const live = (patch: object = {}) => ({ characters: [{ characterId: 'c1' }], ...patch }) as unknown as LiveView
const token = (id: string, name: string, tone: string, more = {}) => ({ id, name, tone, kind: 'entity', ...more })
const group = (id: string, view: LiveView, portraits = NONE) => galleryOf(game, view, { c1: 'ash.webp' }, portraits).find(g => g.id === id)!.people

describe('galleryOf', () => {
  it('always has foes, characters and NPCs, in that order, for a game with none of them too', () => {
    const groups = galleryOf({ members: [] }, live({ characters: [] }), {}, NONE)
    expect(groups.map(g => [g.label, g.people.length])).toEqual([['Foes', 0], ['Characters', 0], ['NPCs', 0]])
  })

  it('has each character with the portrait and name they have at the table', () => {
    expect(group('characters', live())).toMatchObject([{ name: 'Ash', url: 'ash.webp' }])
  })

  it('has one picture for foes of a kind, from the fight and the map, and none of your own side', () => {
    const view = live({
      fight: { sides: ['party', 'foes'], entities: [{ id: 'c1', name: 'Ash', side: 'party' }, { id: 'f1', name: 'Rat 1', side: 'foes' }, { id: 'f2', name: 'Rat 2', side: 'foes' }] },
      pieces: [token('e:1', 'Rat 1', 'hostile'), token('e:2', 'Eel', 'hostile')],
    })
    expect(group('foes', view, { ...NONE, fighters: { f2: 'rat.webp' }, pieces: { 'e:2': 'eel.webp' } }))
      .toMatchObject([{ name: 'Rat', url: 'rat.webp' }, { name: 'Eel', url: 'eel.webp' }])
  })

  it('tells the GM which foes no player sees: a kind is hidden only while all of it is', () => {
    const view = live({ pieces: [token('e:1', 'Rat 1', 'hostile', { shown: false }), token('e:2', 'Rat 2', 'hostile', { shown: true }), token('e:3', 'Eel', 'hostile', { shown: false })] })
    expect(group('foes', view).map(f => [f.name, f.note])).toEqual([['Rat', undefined], ['Eel', 'Hidden from players']])
  })

  it('puts the NPCs in this scene first, then those met earlier, and says nothing a player was not sent', () => {
    const view = live({ people: [{ key: 'a', name: 'Oswin', away: true }, { key: 'b', name: 'Mara', attitude: 'Wary' }] })
    expect(group('npcs', view).map(p => [p.name, p.attitude, p.note])).toEqual([['Mara', 'Wary', undefined], ['Oswin', undefined, 'Met earlier']])
  })

  it('has an NPC seen only as a token while it has a portrait, once', () => {
    const view = live({ people: [{ key: 'b', name: 'Mara' }], pieces: [token('e:1', 'Mara', 'other'), token('e:2', 'Pim', 'other'), token('e:3', 'Gull', 'other')] })
    expect(group('npcs', view, { ...NONE, pieces: { 'e:1': 'm.webp', 'e:2': 'p.webp' } }).map(p => p.name)).toEqual(['Mara', 'Pim'])
  })
})

describe('the GM’s change before the API answers', () => {
  const people = [{ key: 'a', name: 'Mara', personId: 'mara', shown: true }, { key: 'b', name: 'Oswin', personId: 'oswin', shown: false }]
  const view = live({ people, stage: { sceneId: 'dock', map: false, rev: 1 } })

  it('keeps those shown as met when the scene changes, and nobody else', () => {
    expect(withChanges(view, [{ stage: { sceneId: 'lake' } }]).people).toMatchObject([{ name: 'Mara', shown: false, met: true, away: true }])
  })

  it('takes away someone met earlier once they are hidden', () => {
    const next = withChanges(view, [{ stage: { sceneId: 'lake' } }, { person: { id: 'mara', shown: false } }])
    expect(next.people).toEqual([])
    expect(withChanges(view, [{ person: { id: 'mara', shown: false } }]).people).toHaveLength(2)
  })
})
