// The story's rules for games unlike Emberreach (VTTER-232): one with its own ladder and no fights, and one with nothing of
// the kind. Nothing about either is in the shared code. And how an adventure's counters are read.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseAdventure } from '../src/adventure.ts'
import { registerAdventureRules, type AdventureRules } from '../src/gameset.ts'
import { ValidationError } from '../src/sheet.ts'
import { attitudeOf, parseStory, peopleAttitude, runStory, storyView, type StoryAdventure } from '../src/story.ts'
import type { LiveState } from '../src/live.ts'

const SEA = 'testsea'
const BARE = 'testbare'
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const base = {
  levels: { min: 0, max: 0 }, attributes: ['Keel'],
  checks: { skillLists: [], attributeOnly: true, difficulties: [{ name: 'Mild', dc: 6 }], default: { attribute: 'Keel', skill: '', difficulty: 'Mild' } },
  foe: { tiers: ['small'], defaultTier: 'small', attributeCaps: { min: 0, max: { small: 1 }, npcMax: 1 }, fields: [] },
} as unknown as AdventureRules
const attitudes = { options: [{ id: 'mutinous', label: 'Mutinous' }, { id: 'steady', label: 'Steady' }, { id: 'sworn', label: 'Sworn' }], default: 'steady', enemy: 'mutinous', allies: { from: 'sworn', perCharacter: 2 } }

let undo: (() => void)[] = []
beforeEach(() => {
  undo = [
    registerAdventureRules(SEA, { ...base, attitudes, rests: [{ id: 'shore-leave', label: 'Shore leave', action: 'rest' }] }),
    registerAdventureRules(BARE, base),
  ]
})
afterEach(() => undo.forEach(f => f()))

const adventure = {
  npcs: [{ id: 'mate', name: 'The mate', attitude: 'sworn' }, { id: 'cook', name: 'The cook', attitude: 'unheard-of' }], enemies: [{ id: 'eel', name: 'Eel' }],
  counters: [{ id: 'storm', label: 'Storm', max: 3, rests: {}, notes: [{ at: 1, text: 'Clouds.' }, { at: 2, text: 'Rain.' }] }],
} as unknown as StoryAdventure
const state = { rev: 1, stage: { sceneId: null, mapId: null, rev: 0 }, table: {}, characters: { [A]: { memberId: 'ana', values: {}, start: {} } } } as unknown as LiveState
const characters = [{ characterId: A, memberId: 'ana', sheet: { name: 'Ash' } as never }]
const run = (gameSet: string, kind: 'cast' | 'counter' | 'rest', body: object, from = state) =>
  runStory(parseStory(kind, body, gameSet), { gameSet, n: 2, by: 'gm', gm: true, state: from, characters, adventure, rng: () => 0.5 })
const see = (gameSet: string, s: LiveState, gm: boolean) => storyView({ gameSet, state: s, characters, me: gm ? 'gm' : 'ana', gm, open: true, adventure: gm ? adventure : null })

describe('a game with its own ladder', () => {
  it('starts everyone on its steps', () => {
    const at = (list: 'npcs' | 'enemies', id: string) => attitudeOf(attitudes, {}, { list, id }, adventure).id
    expect([at('npcs', 'mate'), at('npcs', 'cook'), at('enemies', 'eel')]).toEqual(['sworn', 'steady', 'mutinous'])
  })

  it('lets someone join where it says, without a fight to join', () => {
    const cast = (id: string) => ({ list: 'npcs', id, ally: { characterId: A, on: true } })
    expect(() => run(SEA, 'cast', cast('cook'))).toThrow(ValidationError)
    const joined = run(SEA, 'cast', cast('mate')).state
    expect(see(SEA, joined, false)).toEqual({ allies: [{ name: 'The mate', characterId: A, fights: false }] })
    expect(run(SEA, 'cast', { list: 'npcs', id: 'mate', attitude: 'steady' }, joined)).toMatchObject({ state: { story: { allies: [] } }, events: ['The mate leaves Ash'] })
  })

  it('refuses the steps of another game', () => {
    expect(() => parseStory('cast', { list: 'npcs', id: 'mate', attitude: 'friendly' }, SEA)).toThrow(ValidationError)
  })

  it('can\'t rest without rules to rest by', () => {
    const offered = run(SEA, 'rest', { do: 'offer', id: 'shore-leave' }).state
    expect(() => run(SEA, 'rest', { do: 'take', n: 2, characterId: A }, offered)).toThrow('This game has no rests')
    expect(see(SEA, offered, false)).toEqual({})
  })
})

describe('a game with none of it', () => {
  it('refuses every part, and shows nothing', () => {
    expect(() => parseStory('cast', { list: 'npcs', id: 'mate', shown: true }, BARE)).toThrow('Nobody has an attitude in this game')
    expect(() => parseStory('rest', { do: 'offer', id: 'short' }, BARE)).toThrow(ValidationError)
    expect(see(BARE, state, false)).toEqual({})
    expect(Object.keys(see(BARE, state, true))).toEqual(['counters'])
    expect(peopleAttitude(BARE, state, 'mate', adventure, true)).toBeUndefined()
  })
})

describe('a counter', () => {
  it('says what it passes on the way up, and nothing on the way down', () => {
    const up = run(BARE, 'counter', { id: 'storm', value: 2 })
    expect(up).toMatchObject({ events: [], gmEvents: ['Storm: 2 of 3. Clouds. Rain.'] })
    expect(up.what).toBeUndefined()
    expect(run(BARE, 'counter', { id: 'storm', value: 1 }, up.state).gmEvents).toEqual(['Storm: 1 of 3'])
  })
})

describe('an adventure\'s counters', () => {
  const draft = (counters: unknown, gameSet = SEA) => ({ gameSet, title: 'T', summary: '', levelMin: 0, levelMax: 0, visibility: 'private', scenes: [], hooks: [], enemies: [], npcs: [], counters })
  const storm = { id: 'storm', label: 'Storm', max: 3, rests: { 'shore-leave': 1 }, notes: [{ at: 2, text: 'Rain.' }] }

  it('are kept field by field, and left out when there are none', () => {
    expect(parseAdventure(draft([{ ...storm, extra: 1 }])).counters).toEqual([storm])
    for (const none of [undefined, []]) expect(parseAdventure(draft(none))).not.toHaveProperty('counters')
  })

  it.each([
    ['a rest the game hasn\'t got', { ...storm, rests: { nap: 1 } }], ['a note past its end', { ...storm, notes: [{ at: 4, text: 'x' }] }],
    ['no end', { ...storm, max: 0 }], ['no name', { ...storm, label: '' }],
  ])('refuse %s', (_what, counter) => {
    expect(() => parseAdventure(draft([counter]))).toThrow(ValidationError)
  })

  it('refuse two with one id', () => {
    expect(() => parseAdventure(draft([storm, storm]))).toThrow(ValidationError)
  })
})
