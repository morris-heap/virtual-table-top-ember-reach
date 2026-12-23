// An attack held to its range at the live table (VTTER-240): the API refuses one out of range whoever asks and however, and
// neither what a player is offered nor a refusal tells of a token the GM hasn't shown.
import { describe, expect, it } from 'vitest'
import { distance } from '../../app/src/engine/hex.ts'
import { pieceRulesOf } from '../../app/src/engine/pieces.ts'
import { parseFightBody } from '../src/fight.ts'
import { ANA, ANA_CHARACTER, BEN, BEN_CHARACTER, G1, GM, world } from './live-world.ts'

const MAP = '33333333-3333-4333-8333-333333333333'
const grid = { width: 12, height: 12 }
const { ranges } = pieceRulesOf('emberreach')!
const reach = ranges[0]!.max
const HERE = 6 * grid.width + 5
const NEXT = HERE - grid.width
const FAR = HERE - 4 * grid.width

/** A fight of two grubbins with everyone on the map: one beside Ana's character, and one well away. */
async function table(at = [NEXT, FAR]) {
  const w = world()
  const foe = (id: string, hex: number) => ({ id, kind: 'entity', type: 'foe', at: [hex, 1], ref: { foe: 'grubbin' } })
  const map = {
    id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', ...grid, createdAt: 'x', updatedAt: 'x',
    objects: [{ id: 's', kind: 'portal', type: 'start', at: [98, 1] }, foe('one', at[0]!), foe('two', at[1]!)],
  }
  w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
  const view = async (who: string) => w.call('GET', `/games/${G1}/live`, who)
  const post = async (who: string, change: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view(GM)).body.rev, ...change })
  const send = async (who: string, change: object) => {
    const r = await post(who, change)
    expect(r.status, r.text).toBe(200)
    return r
  }
  await send(GM, { stage: { sceneId: null, mapId: MAP } })
  await send(GM, { move: { piece: `c:${ANA_CHARACTER}`, to: HERE } })
  await send(GM, { move: { piece: `c:${BEN_CHARACTER}`, to: HERE + 5 * grid.width } })
  await send(GM, { fight: { do: 'start', foes: [], tokens: ['e:one', 'e:two'], setup: {} } })
  /** Whoever is named takes their turn: cards are drawn and played until it is theirs. */
  const turnOf = async (entity: string) => {
    for (let n = 0; n < 60; n++) {
      const { fight } = (await view(GM)).body
      if (fight.active === entity) return
      const { can } = fight
      const next = can.draw.length ? { do: 'draw', hand: can.draw[0] }
        : can.begin.length ? { do: 'begin', entity: can.begin.includes(entity) ? entity : can.begin[0] }
          : can.endTurn ? { do: 'endTurn' } : can.finish ? { do: 'finish' }
            : can.play.length ? { do: 'play', hand: can.play[0].hand, card: can.play[0].card } : { do: 'endRound' }
      await send(GM, { fight: next })
    }
    throw new Error(`${entity} never had a turn`)
  }
  const act = (who: string, fight: object) => post(who, { fight: { do: 'act', ...fight } })
  return { view, send, act, turnOf }
}
const strike = (target: string) => ({ entity: ANA_CHARACTER, action: 'attack', target })
type Offered = { action: string; targets: string[]; far?: { id: string; why: string }[]; unsure?: string[] }
const attackOf = (r: { body: { fight: { can: { actions: Offered[] } } } }) => r.body.fight.can.actions.find(a => a.action === 'attack')!

describe('an attack at the table', () => {
  it('is refused out of range, for a player and the GM alike, and lands on the very token picked in range', async () => {
    expect(distance(grid, HERE, NEXT)).toBeLessThanOrEqual(reach)
    expect(distance(grid, HERE, FAR)).toBeGreaterThan(reach)
    const t = await table()
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.turnOf(ANA_CHARACTER)
    for (const who of [ANA, GM]) {
      expect(attackOf(await t.view(who))).toMatchObject({ targets: ['grubbin-1'], far: [{ id: 'grubbin-2' }] })
      const no = await t.act(who, strike('grubbin-2'))
      expect(no.status).toBe(400)
      expect(no.body.error).toMatch(/This attack reaches/)
    }
    const hit = await t.act(ANA, strike('grubbin-1'))
    expect(hit.status, hit.text).toBe(200)
    // Everyone sees the line, the other player among them.
    for (const who of [ANA, BEN, GM]) expect((await t.view(who)).body.fight.aimed).toEqual({ entity: ANA_CHARACTER, targets: ['grubbin-1'] })
  })

  it('says and does the same of a hidden token as of none, and only the GM is held to where it is', async () => {
    const hidden = await table()
    await hidden.turnOf(ANA_CHARACTER)
    const seen = await hidden.view(ANA)
    expect(attackOf(seen)).toMatchObject({ targets: ['grubbin-1', 'grubbin-2'], unsure: ['grubbin-1', 'grubbin-2'] })
    expect(attackOf(seen)).not.toHaveProperty('far')
    expect(seen.text).not.toContain('e:one')
    expect((await hidden.act(GM, strike('grubbin-2'))).status).toBe(400)
    expect((await hidden.act(ANA, strike('grubbin-2'))).status).toBe(200)
    // Ana sees who was aimed at, with no token to draw a line to.
    const after = await hidden.view(ANA)
    expect(after.body.fight.aimed.targets).toEqual(['grubbin-2'])
    expect(after.body.fight.tokens).not.toHaveProperty('grubbin-2')
  })

  it('lets the GM pick a character for a foe\'s attack, and shows both players who it is', async () => {
    const t = await table()
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.turnOf('grubbin-1')
    const act = (target: string) => t.act(GM, { entity: 'grubbin-1', action: 'foe-attack', target })
    expect((await act(BEN_CHARACTER)).status).toBe(400)
    const r = await act(ANA_CHARACTER)
    expect(r.status, r.text).toBe(200)
    // It waits for Ana to dodge, and already shows whom it is aimed at.
    expect((await t.view(ANA)).body.fight.waiting.kind).toBe('roll')
    for (const who of [ANA, BEN]) expect((await t.view(who)).body.fight).toMatchObject({ aimed: { entity: 'grubbin-1', targets: [ANA_CHARACTER] }, tokens: { 'grubbin-1': 'e:one' } })
  })
})

describe('the hex in a request', () => {
  const act = (hex: unknown) => parseFightBody({ do: 'act', entity: 'a', action: 'b', hex })
  it('is a whole number and nothing else', () => {
    expect(act(5)).toEqual({ do: 'act', entity: 'a', action: 'b', hex: 5 })
    for (const bad of [-1, 1.5, '5', null, {}, 1e9]) expect(() => act(bad)).toThrow(/fight.hex/)
  })
})
