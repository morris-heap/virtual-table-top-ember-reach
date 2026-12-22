// Live table helpers (VTTER-87): chip limits, socket messages and reconnecting. Numbers come from /data.
import tokens from '../../../data/gamesets/emberreach/tokens.json'
import { describe, expect, it } from 'vitest'
import gameData from '../../../data/game.json'
import type { LiveCharacter, LiveView } from '../api/types.ts'
import { apartHeld, canTakeToken, liveDefinition, PING_MS, reconnectDelay, socketAction, socketAddress, stepTokens, tokenCount, tokenWorth, withChanges } from './live.ts'

// Emberreach's tokens property (chips), read from its GameSet the way the page reads it.
const chips = liveDefinition('emberreach').character.find(p => p.type === 'tokens')!

const none = { white: 0, red: 0, blue: 0, mythic: 0 }
const character = (chips = none, cap = 6): LiveCharacter => ({
  characterId: 'h', canEdit: true, max: { grit: 10, ember: 3, wounds: 3, chips: cap },
  state: { grit: 10, ember: 3, wounds: [], deathFails: 0, down: false, stable: false, supplyDie: 'd8', chips, conditions: [], oathSpent: false, oathbreaks: 0, leftPlay: null },
})

describe('chips', () => {
  it('counts chips toward the cap without Mythic ones, and their worth from core.json', () => {
    const c = { white: 1, red: 2, blue: 1, mythic: 2 }
    expect(tokenCount(chips, c)).toBe(4)
    const worth = Object.fromEntries(tokens.colours.map(x => [x.id, x.worth]))
    expect(tokenWorth(chips, c)).toBe(worth.white + 2 * worth.red + worth.blue)
  })

  it('stops a colour at the cap, but not a Mythic chip, which is limited by how many exist', () => {
    const full = character({ ...none, white: 6 }, 6)
    expect(canTakeToken(chips, full, 'red', [full])).toBe(false)
    expect(canTakeToken(chips, full, 'mythic', [full])).toBe(true)
    expect(canTakeToken(chips, character(none, 6), 'blue', [character()])).toBe(true)
  })

  it('stops Mythic chips once every one at the table is held', () => {
    const a = character({ ...none, mythic: tokens.apart.tableTotal })
    const b = character()
    expect(apartHeld(chips, [a, b])).toBe(tokens.apart.tableTotal)
    expect(canTakeToken(chips, b, 'mythic', [a, b])).toBe(false)
  })

  it('steps one colour up or down, never below zero', () => {
    expect(stepTokens(none, 'red', 1)).toEqual({ ...none, red: 1 })
    expect(stepTokens(none, 'mythic', -1)).toEqual(none)
  })
})

describe('withChanges', () => {
  const view: LiveView = { rev: 3, gameSet: 'emberreach', table: { dread: 2 }, canSetTable: true, stage: { map: false, rev: 0 }, characters: [{ ...character(), characterId: 'a' }, { ...character(), characterId: 'b' }], lastChange: null }

  it('shows changes still on their way over the last read, in order, and leaves the read alone', () => {
    const shown = withChanges(view, [
      { table: { dread: 4 } },
      { character: { id: 'a', set: { chips: { ...none, red: 1 } } } },
      { character: { id: 'a', set: { chips: { ...none, red: 2 }, grit: 7 } } },
    ])
    expect(shown.table.dread).toBe(4)
    expect(shown.characters[0].state).toMatchObject({ grit: 7, ember: 3, chips: { ...none, red: 2 } })
    expect(shown.characters[1]).toEqual(view.characters[1])
    expect(shown.rev).toBe(3)
    expect(view.table.dread).toBe(2)
    expect(view.characters[0].state.chips).toEqual(none)
  })

  it('with nothing waiting, is the read itself', () => {
    expect(withChanges(view, [])).toBe(view)
  })
})

describe('socketAction', () => {
  it('reads a change the page doesn’t have yet, and skips one it already has', () => {
    expect(socketAction('{"type":"changed","rev":4}', 3)).toBe('fetch-live')
    expect(socketAction('{"type":"changed","rev":3}', 3)).toBe('none')
    expect(socketAction('{"type":"changed","rev":1}', null)).toBe('fetch-live')
  })

  it('reloads the Game on a roster change, and ignores anything else', () => {
    expect(socketAction('{"type":"roster"}', 3)).toBe('reload-game')
    expect(socketAction('{"type":"log"}', 3)).toBe('fetch-log')
    for (const junk of ['pong', '{', 'null', '{"type":"other"}', 5]) expect(socketAction(junk, 3)).toBe('none')
  })
})

describe('reconnecting', () => {
  it('backs off 1 s, 2 s, 4 s … up to 30 s', () => {
    expect([0, 1, 2, 3, 10].map(reconnectDelay)).toEqual([1000, 2000, 4000, 8000, 30_000])
  })

  it('pings inside API Gateway’s 10-minute idle timeout', () => {
    expect(PING_MS).toBe(gameData.live.pingSeconds * 1000)
    expect(PING_MS).toBeLessThan(10 * 60 * 1000)
  })

  it('puts the ticket on the socket address', () => {
    expect(socketAddress('wss://x/live', 'ab12')).toBe('wss://x/live?ticket=ab12')
    expect(socketAddress('wss://x/live?a=1', 'ab12')).toBe('wss://x/live?a=1&ticket=ab12')
  })
})

describe('withChanges and the stage (VTTER-222)', () => {
  const view: LiveView = { rev: 3, gameSet: 'emberreach', table: { dread: 2 }, canSetTable: true, stage: { map: true, rev: 2, sceneId: 'a', mapId: 'm1' }, characters: [], lastChange: null }

  it("shows the scene at once, and leaves the map to the API when the GM didn't name one", () => {
    expect(withChanges(view, [{ stage: { sceneId: 'b' } }]).stage).toEqual({ map: true, rev: 2, sceneId: 'b', mapId: 'm1' })
  })

  it('shows a map the GM named, or an empty stage, at once', () => {
    expect(withChanges(view, [{ stage: { sceneId: 'b', mapId: 'm2' } }]).stage).toMatchObject({ sceneId: 'b', mapId: 'm2', map: true })
    expect(withChanges(view, [{ stage: { sceneId: null, mapId: null } }]).stage).toMatchObject({ sceneId: null, mapId: null, map: false })
  })
})

describe("withChanges and the scene's images (VTTER-223)", () => {
  const slides = { count: 3, at: 0, shown: true }
  const view: LiveView = { rev: 3, gameSet: 'emberreach', table: {}, canSetTable: true, stage: { map: false, rev: 2, sceneId: 'a', mapId: null, image: true, slides }, characters: [], lastChange: null }

  it('shows a step, or hiding it, at once', () => {
    expect(withChanges(view, [{ slide: { at: 1 } }, { slide: { shown: false } }]).stage.slides).toEqual({ count: 3, at: 1, shown: false })
  })

  it('takes the images down with another scene or map, and leaves the next to the API', () => {
    for (const stage of [{ sceneId: 'b' }, { sceneId: 'a', mapId: 'm1' }]) {
      const next = withChanges(view, [{ stage }]).stage
      expect(next).not.toHaveProperty('slides')
      expect(next).not.toHaveProperty('image')
    }
  })
})
