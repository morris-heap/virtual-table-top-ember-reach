// Which token each fighter is (VTTER-262): how they are joined, and that a player is never told of a token the GM hasn't shown.
import { describe, expect, it } from 'vitest'
import fights from '../../data/gamesets/fights.json'
import { buildFight, applyFight, loadFightRules } from '../../app/src/engine/gameset/fight.ts'
import { findGameSet, registerGameSet } from '../../app/src/engine/gameSets.ts'
import { markFightTokens, parseFightBody } from '../src/fight.ts'
import { joinTokens, tokensFor } from '../src/fight-tokens.ts'
import { outMark, pieceRulesOf } from '../src/live-pieces.ts'
import type { LiveState } from '../src/live.ts'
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

  it('never moves the token of one that is out or was picked, and gives neither a new one (VTTER-306)', () => {
    const map = [rat('e:a', 'Rat 1'), rat('e:b', 'Rat 2', true)]
    for (const why of [{ out: true }, { picked: true }]) {
      expect(joinTokens([{ ...fighter(1), ...why }], map, { 'rat-1': 'e:a' })).toEqual({ 'rat-1': 'e:a' })
      expect(joinTokens([{ ...fighter(1), ...why }], map)).toEqual({})
    }
  })

  it('gives nobody a token already marked as out, but lets one keep its own', () => {
    const map = [{ ...rat('e:a', 'Rat 1', true), out: true }, rat('e:b', 'Rat 2')]
    expect(joinTokens([fighter(1)], map)).toEqual({ 'rat-1': 'e:b' })
    expect(joinTokens([fighter(1)], map, { 'rat-1': 'e:a' })).toEqual({ 'rat-1': 'e:a' })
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
  async function table(more: object[] = []) {
    const w = world()
    const map = {
      id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', width: 12, height: 12, createdAt: 'x', updatedAt: 'x',
      objects: [{ id: 's', kind: 'portal', type: 'start', at: [98, 1] }, foe('one', 30), foe('two', 33), ...more],
    }
    w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
    const view = (who: string) => w.call('GET', `/games/${G1}/live`, who)
    const send = async (change: object) => {
      const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: (await view(GM)).body.rev, ...change })
      expect(r.status, r.text).toBe(200)
      return r
    }
    const refused = async (change: object, who = GM) => (await w.call('POST', `/games/${G1}/live`, who, { rev: (await view(GM)).body.rev, ...change }))
    return { view, send, refused }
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
    expect(before.body.fight.hands.find((h: { members: string[] }) => h.members.includes('grubbin-1')).members).toEqual(['grubbin-1', 'grubbin-2'])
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
  // --- VTTER-306 ---
  const OUT = outMark(pieceRulesOf('emberreach')!)!.id
  const up = { stage: { sceneId: null, mapId: MAP } }
  const pick = (...tokens: string[]) => ({ fight: { do: 'start', foes: [], tokens, setup: {} } })
  const grit = (entity: string, value: number) => ({ fight: { do: 'correct', entity, property: 'grit', value } })
  type Sent = { id: string; at: number; flags: string[] }
  const outOf = (r: { body: { pieces: Sent[] } }) => r.body.pieces.filter(p => p.flags.includes(OUT)).map(p => p.id)
  const third = foe('three', 36)

  it('offers the GM the enemies on the map, and starts one fighter for each picked, joined to its own token', async () => {
    const t = await table([third, { ...foe('lurker', 40), gmOnly: true }, { id: 'who', kind: 'entity', type: 'npc', at: [44, 1], ref: { npc: 'oswin' } }])
    await t.send(up)
    const { tokens } = (await t.view(GM)).body.fightSetup
    expect(tokens.map((x: { id: string; entry: string; skip?: string }) => [x.id, x.entry, x.skip])).toEqual([
      ['e:one', 'grubbin', undefined], ['e:two', 'grubbin', undefined], ['e:three', 'grubbin', undefined], ['e:lurker', 'grubbin', 'concealed'],
    ])
    expect((await t.view(ANA)).body.fightSetup).toBeUndefined()
    // Two of the three, and one that isn't on the map: that one never takes the token left out.
    await t.send({ fight: { do: 'start', foes: [{ id: 'grubbin', count: 1 }], tokens: ['e:three', 'e:one'], setup: {} } })
    const joins = { ...HEROES, 'grubbin-1': 'e:one', 'grubbin-2': 'e:three' }
    const { fight } = (await t.view(GM)).body
    expect(fight.entities.filter((e: { id: string }) => e.id.startsWith('grubbin'))).toHaveLength(3)
    expect(fight.tokens).toEqual(joins)
    // Showing another doesn't move anyone.
    await t.send({ show: { pieces: ['e:two'], shown: true } })
    expect((await t.view(GM)).body.fight.tokens).toEqual(joins)
  })

  it('refuses a token that is no foe on this map, and tokens with no map up', async () => {
    const t = await table()
    expect((await t.refused(pick('e:one'))).status).toBe(400)
    await t.send(up)
    expect((await t.refused(pick('e:nobody'))).status).toBe(400)
    expect((await t.refused(pick(`c:${ANA_CHARACTER}`))).status).toBe(400)
    expect((await t.refused(pick('e:one'), ANA)).status).toBe(403)
    expect(() => parseFightBody({ do: 'start', foes: [{ id: 'grubbin', count: 20 }], tokens: Array.from({ length: 21 }, (_, i) => `e:t${i}`) })).toThrow('at most')
  })

  it('marks the right one of three, for everyone, until its Grit is corrected, and keeps the mark after the fight', async () => {
    const t = await table([third])
    await t.send(up)
    await t.send({ show: { pieces: ['e:one', 'e:two', 'e:three'], shown: true } })
    await t.send(pick('e:one', 'e:two', 'e:three'))
    await t.send(grit('grubbin-2', 0))
    for (const who of [GM, ANA]) expect(outOf(await t.view(who)), who).toEqual(['e:two'])
    // The mark says only that it is out.
    expect((await t.view(ANA)).body.pieces.find((p: Sent) => p.id === 'e:two')).toEqual({
      id: 'e:two', kind: 'entity', name: expect.any(String), at: 33, tone: 'hostile', mine: false, canMove: false, flags: [OUT], links: {},
    })
    await t.send(grit('grubbin-2', 3))
    for (const who of [GM, ANA]) expect(outOf(await t.view(who)), who).toEqual([])
    await t.send(grit('grubbin-3', 0))
    await t.send({ fight: { do: 'end' } })
    for (const who of [GM, ANA]) expect(outOf(await t.view(who)), who).toEqual(['e:three'])
    // The next fight starts without it, though the GM may tick it again.
    const next = (await t.view(GM)).body.fightSetup.tokens
    expect(next.filter((x: { skip?: string }) => x.skip === 'out').map((x: { id: string }) => x.id)).toEqual(['e:three'])
  })

  it('tells a player nothing of a hidden token that is out: no mark, no join, no change to what they read', async () => {
    const t = await table()
    await t.send(up)
    await t.send({ show: { pieces: ['e:one'], shown: true } })
    await t.send(pick('e:one', 'e:two'))
    await t.send(grit('grubbin-2', 0))
    expect(outOf(await t.view(GM))).toEqual(['e:two'])
    const seen = await t.view(ANA)
    expect(outOf(seen)).toEqual([])
    expect(seen.body.fight.tokens).toEqual({ ...HEROES, 'grubbin-1': 'e:one' })
    expect(seen.text).not.toContain('e:two')
    expect(seen.text).not.toContain(`"${OUT}"`)
    // Shown later, it is seen as it is.
    await t.send({ show: { pieces: ['e:two'], shown: true } })
    expect(outOf(await t.view(ANA))).toEqual(['e:two'])
  })

  it('lets the GM set the mark by hand outside a fight, and leaves it to the fight for those in one', async () => {
    const t = await table()
    await t.send(up)
    const mark = (piece: string, value: boolean) => ({ mark: { piece, mark: OUT, value } })
    await t.send(mark('e:one', true))
    expect(outOf(await t.view(GM))).toEqual(['e:one'])
    expect((await t.refused(mark('e:one', false), ANA)).status).toBe(403)
    await t.send(mark('e:one', false))
    await t.send(pick('e:one'))
    expect((await t.refused(mark('e:one', true))).status).toBe(400)
    expect((await t.refused(mark(`c:${ANA_CHARACTER}`, true))).status).toBe(400)
    // One that isn't in the fight is still the GM's.
    await t.send(mark('e:two', true))
    expect(outOf(await t.view(GM))).toEqual(['e:two'])
  })

  it('keeps it where it fell, with its hex free for others', async () => {
    const t = await table()
    await t.send(up)
    await t.send(pick('e:one', 'e:two'))
    const onto = { move: { piece: `c:${ANA_CHARACTER}`, to: 30 } }
    expect((await t.refused(onto)).status).toBe(400)
    await t.send(grit('grubbin-1', 0))
    await t.send(onto)
    const at = Object.fromEntries((await t.view(GM)).body.pieces.map((p: Sent) => [p.id, p.at]))
    expect([at['e:one'], at[`c:${ANA_CHARACTER}`]]).toEqual([30, 30])
  })

  // --- VTTER-352 ---
  it('shows the players the enemies a fight starts with when asked to, and never tells of one left out', async () => {
    const t = await table([third, { ...foe('lurker', 40), gmOnly: true, name: 'The Lurker' }])
    await t.send(up)
    // Everything the GM looks at while picking changes nothing for them.
    const before = await t.view(ANA)
    for (const id of ['e:one', 'e:two', 'e:three', 'lurker', 'Lurker']) expect(before.text).not.toContain(id)
    await t.send({ fight: { do: 'start', foes: [], tokens: ['e:one', 'e:three'], show: true, setup: {} } })
    const theirs = await t.view(ANA)
    expect(theirs.body.pieces.map((p: Sent) => p.id)).toEqual(expect.arrayContaining(['e:one', 'e:three']))
    expect(Object.values(theirs.body.fight.tokens)).toEqual(expect.arrayContaining(['e:one', 'e:three']))
    for (const id of ['e:two', 'lurker', 'Lurker']) expect(theirs.text).not.toContain(id)
    // Undone, they are hidden again.
    await t.send({ undo: { n: (await t.view(GM)).body.undo.n } })
    expect((await t.view(ANA)).text).not.toContain('e:one')
  })

  it('refuses to show one that is GM only on the map, and then starts nothing', async () => {
    const t = await table([{ ...foe('lurker', 40), gmOnly: true }])
    await t.send(up)
    expect((await t.refused({ fight: { ...pick('e:one', 'e:lurker').fight, show: true } })).status).toBe(400)
    expect((await t.refused({ fight: { ...pick('e:one').fight, show: 'yes' } })).status).toBe(400)
    expect((await t.view(GM)).body.fight).toBeNull()
    expect((await t.view(ANA)).text).not.toContain('e:one')
  })

  it('shows nobody unless asked to', async () => {
    const t = await table()
    await t.send(up)
    await t.send(pick('e:one'))
    expect((await t.view(ANA)).text).not.toContain('e:one')
  })
})

describe('in a made-up game whose fighters go out for another reason (VTTER-306)', () => {
  it('marks them with its own mark, by its own rule, and clears it the same way', async () => {
    const { combat, version } = structuredClone(fights.gameSets.emberreach) as { combat: { correct: Record<string, object[]> }; version: { tables: Record<string, { removedWhen?: string }> } }
    // A foe here is out once nothing is left of its nerve, whatever its Grit.
    version.tables.foe!.removedWhen = 'resolve <= 0 or redeemed or taken'
    combat.correct.foe = [{ value: 'resolve', of: 'maxGrit', label: 'Nerve' }]
    const base = findGameSet('emberreach')!
    const off = registerGameSet({ ...base, id: 'made-up', pieces: { ...(base.pieces as object), marks: [{ id: 'fled', label: 'Fled', type: 'flag', out: true }] } })
    try {
      const rules = loadFightRules({ combat, version })
      const start = buildFight(rules, {
        characters: [{ id: 'x', name: 'X', owner: 'o', sheet: { name: 'X' }, maxima: { grit: 10 }, live: {} }],
        foes: [{ id: 'rat', name: 'Rat', count: 2, block: { grit: 9, resolve: 9, defense: 10 } }],
        table: { live: {}, bag: {}, pot: {}, apartHeld: 0, apartPot: 0 }, setup: {},
      }, () => 0.5)
      const set = (fight: typeof start, property: string, value: number) =>
        applyFight(rules, { ...fight, tokens: { m: { 'rat-1': 'e:a', 'rat-2': 'e:b' } } }, { do: 'correct', entity: 'rat-2', property, value }, { id: 'gm', gm: true }, () => 0.5)
      const marks = async (fight: typeof start, places?: LiveState['places']) =>
        (await markFightTokens('made-up', { fight, characters: {}, places } as unknown as LiveState, async () => null)).places
      expect(await marks({ ...start, tokens: { m: { 'rat-1': 'e:a', 'rat-2': 'e:b' } } })).toBeUndefined()
      const fled = set(start, 'resolve', 0)
      const after = await marks(fled)
      expect(after).toEqual({ m: { 'e:b': { flags: ['fled'] } } })
      expect(await marks(set(fled, 'resolve', 1), after)).toEqual({ m: { 'e:b': { flags: [] } } })
    } finally { off() }
  })
})
