// Where the GM is in the story, and what a scene's end takes away (VTTER-156). The properties are a made-up game's.
import { describe, expect, it } from 'vitest'
import type { LiveProp } from '../../../api/src/live-props.ts'
import { liveDefinition } from './live.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { rulesOf } from './adventure.ts'
import { afterScene, sceneRun } from './sceneRun.ts'

const prop = (id: string, type: LiveProp['type']) => ({ id, label: id, type, options: [], colours: [], limit: 9, length: 9, blank: false, perPlayer: 0 }) as LiveProp

describe('afterScene', () => {
  const props = [prop('moods', 'set'), prop('nerve', 'count'), prop('masked', 'flag'), prop('fuel', 'count')]
  const values = { moods: ['spooked', 'calm'], nerve: 3, masked: true, fuel: 4 }

  it('takes out the options named, empties what is wholly the scene\'s, and leaves the rest', () => {
    expect(afterScene({ clears: { moods: ['spooked'], nerve: true, masked: true } }, props, values)).toEqual({ moods: ['calm'], nerve: 0, masked: false, fuel: 4 })
    expect(values.moods).toEqual(['spooked', 'calm'])
  })

  it('changes nothing in a game where nothing lasts a scene', () => {
    expect(afterScene(undefined, props, values)).toEqual(values)
  })

  it('reads what the shipped GameSet says', () => {
    const rule = rulesOf(DEFAULT_GAME_SET).sceneEnd!
    const [[id, gone]] = Object.entries(rule.clears) as [string, string[]][]
    const all = liveDefinition(DEFAULT_GAME_SET).character.find(p => p.id === id)!.options.map(o => o.id)
    expect(gone.length).toBeGreaterThan(0)
    expect(afterScene(rule, liveDefinition(DEFAULT_GAME_SET).character, { [id]: all })[id]).toEqual(all.filter(o => !gone.includes(o)))
  })
})

describe('sceneRun', () => {
  const scenes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const off = [{ id: '~4', after: 'b' }, { id: '~9', after: null }]

  it('follows the written order to its end', () => {
    expect(sceneRun(scenes, off, 'a')).toEqual({ written: scenes[0], improvised: null, back: null, next: scenes[1], last: false })
    expect(sceneRun(scenes, off, 'c')).toMatchObject({ next: null, last: true })
  })

  it('picks the story up from where an improvised scene left it', () => {
    expect(sceneRun(scenes, off, '~4')).toEqual({ written: null, improvised: off[0], back: scenes[1], next: scenes[2], last: false })
    expect(sceneRun(scenes, off, '~9')).toMatchObject({ back: null, next: scenes[0], last: false })
  })

  it('starts from the first in no scene, or one taken out since', () => {
    for (const id of [null, undefined, 'gone']) expect(sceneRun(scenes, off, id)).toEqual({ written: null, improvised: null, back: null, next: scenes[0], last: false })
    expect(sceneRun([], [], null)).toMatchObject({ next: null, last: false })
  })
})
