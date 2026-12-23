// Which token each fighter is (VTTER-262): how they are joined, and that a player is never told of a token the GM hasn't shown.
import { describe, expect, it } from 'vitest'
import { joinTokens, tokensFor } from '../src/fight-tokens.ts'
import { ANA, ANA_CHARACTER, BEN_CHARACTER, G1, GM, world } from './live-world.ts'

const rat = (id: string, name: string, shown = false) => ({ id, name, shown, cast: { list: 'enemies' as const, id: 'rat' } })
const fighter = (n: number) => ({ id: `rat-${n}`, name: `Rat ${n}`, who: { list: 'enemies' as const, id: 'rat' } })

describe('joining fighters to tokens', () => {
  it('gives each its own token of the same foe: of its own name, else in the map\'s order, and none when they run out', () => {
    const map = [rat('e:a', 'Rat 2'), rat('e:b', 'Rat 1'), { ...rat('e:c', 'Rat 3'), cast: { list: 'npcs' as const, id: 'rat' } }, { id: 'e:d', name: 'Rat 3', shown: true }]
    expect(joinTokens([fighter(1), fighter(2), fighter(3)], map)).toEqual({ 'rat-1': 'e:b', 'rat-2': 'e:a' })
  })

  it('takes those the table can see first, and keeps a visible one whatever else is shown', () => {
    const map = [rat('e:a', 'Rat 1'), rat('e:b', 'Rat 2'), rat('e:c', 'Rat 3', true)]
    const first = joinTokens([fighter(1), fighter(2)], map)
    expect(first).toEqual({ 'rat-1': 'e:c', 'rat-2': 'e:b' })
    expect(joinTokens([fighter(1), fighter(2)], map.map(p => ({ ...p, shown: true })), first)).toEqual(first)
  })

  it('moves a fighter nobody could see to one the GM shows instead', () => {
    const map = [rat('e:a', 'Rat 1'), rat('e:b', 'Rat 2', true)]
    expect(joinTokens([fighter(1)], map, { 'rat-1': 'e:a' })).toEqual({ 'rat-1': 'e:b' })
    expect(joinTokens([fighter(1)], [map[0]!], { 'rat-1': 'gone' })).toEqual({ 'rat-1': 'e:a' })
  })

  it('tells a player only of the tokens they are shown', () => {
    const map = [{ id: 'c:x', shown: true }, rat('e:a', 'Rat 1'), rat('e:b', 'Rat 2', true)]
    const joins = { 'rat-1': 'e:a', 'rat-2': 'e:b' }
    expect(tokensFor(joins, ['x'], map, false)).toEqual({ x: 'c:x', 'rat-2': 'e:b' })
    expect(tokensFor(joins, ['x'], map, true)).toEqual({ x: 'c:x', ...joins })
  })
})

describe('at the table', () => {
  const MAP = '33333333-3333-4333-8333-333333333333'
  const foe = (id: string, at: number) => ({ id, kind: 'entity', type: 'foe', at: [at, 1], ref: { foe: 'grubbin' } })
  async function table() {
    const w = world()
    const map = {
      id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', width: 12, height: 12, createdAt: 'x', updatedAt: 'x',
      objects: [{ id: 's', kind: 'portal', type: 'start', at: [98, 1] }, foe('one', 30), foe('two', 33)],
    }
    w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
    const view = (who: string) => w.call('GET', `/games/${G1}/live`, who)
    const send = async (change: object) => {
      const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: (await view(GM)).body.rev, ...change })
      expect(r.status, r.text).toBe(200)
      return r
    }
    return { view, send }
  }
  const START = { fight: { do: 'start', foes: [{ id: 'grubbin', count: 2 }], setup: {} } }
  const HEROES = { [ANA_CHARACTER]: `c:${ANA_CHARACTER}`, [BEN_CHARACTER]: `c:${BEN_CHARACTER}` }

  it('never links a player\'s turn to a token the GM hasn\'t shown, and links it once it is', async () => {
    const t = await table()
    await t.send({ stage: { sceneId: null, mapId: MAP } })
    await t.send(START)
    expect((await t.view(GM)).body.fight.tokens).toEqual({ ...HEROES, 'grubbin-1': 'e:one', 'grubbin-2': 'e:two' })
    const before = await t.view(ANA)
    expect(before.body.fight.tokens).toEqual(HEROES)
    // The turn is there; nothing says that it has a token.
    expect(before.body.fight.order.toDraw).toContainEqual(['grubbin-1', 'grubbin-2'])
    for (const secret of ['e:one', 'e:two']) expect(before.text).not.toContain(secret)

    await t.send({ show: { pieces: ['e:two'], shown: true } })
    const after = await t.view(ANA)
    expect(Object.values(after.body.fight.tokens)).toContain('e:two')
    expect(after.text).not.toContain('e:one')
    await t.send({ show: { pieces: ['e:two'], shown: false } })
    expect((await t.view(ANA)).body.fight.tokens).toEqual(HEROES)
  })

  it('links nothing with no map up, and joins when one goes up mid-fight', async () => {
    const t = await table()
    await t.send(START)
    expect((await t.view(GM)).body.fight).not.toHaveProperty('tokens')
    await t.send({ stage: { sceneId: null, mapId: MAP } })
    expect((await t.view(GM)).body.fight.tokens).toMatchObject({ 'grubbin-1': 'e:one', 'grubbin-2': 'e:two' })
  })
})
