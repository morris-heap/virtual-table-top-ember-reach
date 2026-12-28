// Enemies the GM adds to the staged map, takes off it, puts back and resets during a Game (VTTER-305): the map itself never
// changes, a player never learns of one that isn't shown, and the fight follows.
import { describe, expect, it } from 'vitest'
import mapData from '../../data/map.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import { registerGameSet, findGameSet } from '../../app/src/engine/gameSets.ts'
import { distance } from '../../app/src/engine/hex.ts'
import { libraryOf, registerLibrary } from '../../app/src/engine/library.ts'
import { addableTypes, pieceRulesOf, type PieceMap } from '../../app/src/engine/pieces.ts'
import { allPieces, applyPiecesRequest, mapPieces } from '../src/live-pieces.ts'
import type { Place } from '../src/live.ts'
import { ANA, ANA_CHARACTER, BEN, G1, G2, GM, world } from './live-world.ts'

const MAP = '33333333-3333-4333-8333-333333333333'
const grid = { width: 12, height: 12 }
const own = pocketwarden.enemies.find(e => e.id === 'grubbin')!
const ready = libraryOf('emberreach')!.enemies.entries.find(e => !pocketwarden.enemies.some(x => x.id === e.id))!
const type = addableTypes(pieceRulesOf('emberreach')!, 'emberreach')[0]!.id
type Sent = { id: string; name: string; at: number; shown?: boolean; flags: string[]; links: object }

async function table(options: Parameters<typeof world>[0] = {}, more: object[] = []) {
  const w = world(options)
  const foe = (id: string, at: number, extra: object = {}) => ({ id, kind: 'entity', type, at: [at, 1], ref: { foe: own.id }, ...extra })
  const map = {
    id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', ...grid, createdAt: 'x', updatedAt: 'x',
    objects: [{ id: 'ground', kind: 'space', type: 'earth', at: [0, 144] }, { id: 's', kind: 'portal', type: 'start', at: [98, 1] }, foe('one', 30), foe('two', 33), foe('spy', 60, { name: 'The Spy', gmOnly: true }), ...more],
  }
  const saved = JSON.stringify(map)
  w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
  const view = (who = GM, game = G1) => w.call('GET', `/games/${game}/live`, who)
  const post = async (change: object, who = GM, game = G1) => w.call('POST', `/games/${game}/live`, who, { rev: (await view(GM, game)).body.rev, ...change })
  const send = async (change: object, game = G1) => {
    const r = await post(change, GM, game)
    expect(r.status, r.text).toBe(200)
    return r
  }
  await send({ stage: { sceneId: null, mapId: MAP } })
  const entities = async (who = GM) => ((await view(who)).body.pieces as (Sent & { kind: string })[]).filter(p => p.kind === 'entity')
  return { w, view, post, send, entities, unchanged: () => JSON.stringify(map) === saved }
}
const add = (count: number, at: number, id = own.id) => ({ pieces: { do: 'add', type, id, count, at } })
const remove = (piece: string) => ({ pieces: { do: 'remove', piece } })
const restore = (...pieces: string[]) => ({ pieces: { do: 'restore', pieces } })
const reset = { pieces: { do: 'reset' } }
const show = (pieces: string[], shown = true) => ({ show: { pieces, shown } })
const added = (list: Sent[]) => list.filter(p => p.id.startsWith('a:'))

describe('adding enemies to the staged map', () => {
  it('adds three, hidden, each in a hex of its own round the one tapped, and players see nothing until they are shown', async () => {
    const t = await table()
    const before = (await t.view(ANA)).body
    const { body } = await t.send(add(3, 70))
    const three = added(body.pieces)
    expect(three.map(p => p.name)).toEqual([3, 4, 5].map(n => `${own.name} ${n}`))
    expect(three.every(p => p.shown === false)).toBe(true)
    expect(three[0]!.at).toBe(70)
    expect(new Set(body.pieces.map((p: Sent) => p.at)).size).toBe(body.pieces.length)
    for (const p of three) expect(distance(grid, 70, p.at)).toBeLessThanOrEqual(1)

    await t.send({ move: { piece: three[1]!.id, to: 100 } })
    const hidden = await t.view(ANA)
    expect(hidden.body.pieces).toEqual(before.pieces)
    expect(hidden.body.enemies).toBeUndefined()
    for (const secret of [own.name, own.id, 'a:']) expect(hidden.text).not.toContain(secret)

    await t.send(show(three.map(p => p.id)))
    const seen = added((await t.view(ANA)).body.pieces)
    expect(seen.map(p => p.name)).toEqual(three.map(p => p.name))
    expect(seen[1]!.at).toBe(100)
    // Who it is in the adventure stays with the GM.
    expect(Object.keys(seen[0]!).sort()).toEqual(['at', 'canMove', 'flags', 'id', 'kind', 'links', 'mine', 'name', 'tone'])
    expect(t.unchanged()).toBe(true)
  })

  it('says nothing to the table about a change only the GM can see', async () => {
    const t = await table()
    const { lastChange } = (await t.view(ANA)).body
    const lines = t.w.logLines().length
    const [id] = added((await t.send(add(1, 70))).body.pieces).map(p => p.id)
    await t.send(remove('e:one'))
    await t.send(restore('e:one'))
    await t.send(remove(id!))
    await t.send(reset)
    expect((await t.view(ANA)).body.lastChange).toEqual(lastChange)
    expect(t.w.logLines()).toHaveLength(lines)
    await t.send(show(['e:one']))
    await t.send(remove('e:one'))
    expect((await t.view(ANA)).body.lastChange.what).toBe('The tokens on the map changed')
  })

  it('takes one from the GameSet’s bestiary too, with a plain name while it is the only one', async () => {
    const t = await table()
    expect(added((await t.send(add(1, 70, ready.id))).body.pieces).map(p => p.name)).toEqual([ready.name])
    // The first keeps its name as others come and go.
    expect(added((await t.send(add(2, 70, ready.id))).body.pieces).map(p => p.name)).toEqual([ready.name, `${ready.name} 2`, `${ready.name} 3`])
  })

  it('puts one on the nearest free hex when somebody is in the one tapped', async () => {
    const t = await table()
    const [one] = added((await t.send(add(1, 30))).body.pieces)
    expect(distance(grid, 30, one!.at)).toBe(1)
    // And it holds its hex like any other.
    expect((await t.post({ move: { piece: 'e:two', to: one!.at } })).status).toBe(400)
  })

  it('leaves no gap in the names for a GM-only twin', async () => {
    const t = await table({}, [{ id: 'lurker', kind: 'entity', type, at: [62, 1], ref: { foe: ready.id }, name: ready.name, gmOnly: true }])
    expect(added((await t.send(add(1, 70, ready.id))).body.pieces)[0]!.name).toBe(ready.name)
  })

  it('refuses what isn’t a foe, a kind that isn’t one, a hex off the map and no map at all', async () => {
    const t = await table()
    const npc = findGameSet('emberreach')!.types.find(x => x.kind === 'entity' && x.id !== type)!.id
    for (const bad of [
      add(1, 70, 'nobody'), add(1, 144), add(0, 70), { pieces: { do: 'add', type: npc, id: own.id, count: 1, at: 70 } }, { pieces: { do: 'add', type: 'earth', id: own.id, count: 1, at: 70 } },
      remove('e:nothing'), remove(`c:${ANA_CHARACTER}`), restore('e:one'), restore('a:00000000'), { pieces: { do: 'swap' } }, remove('x'),
    ]) expect((await t.post(bad)).status, JSON.stringify(bad)).toBe(400)
    await t.send({ stage: { sceneId: null, mapId: null } })
    expect((await t.post(add(1, 70))).status).toBe(400)
    expect((await t.view()).body.enemies).toBeUndefined()
  })

  it('stops at the limit, counted over the Game’s maps, and makes room as some go', async () => {
    const t = await table()
    const most = mapData.limits.addedTokens
    const full = (await t.send(add(most, 70))).body
    expect(added(full.pieces)).toHaveLength(most)
    expect(full.enemies.room).toBe(0)
    expect((await t.post(add(1, 70))).status).toBe(400)
    await t.send(remove(added(full.pieces)[0]!.id))
    expect((await t.view()).body.enemies.room).toBe(1)
    expect((await t.post(add(2, 70))).status).toBe(400)
    await t.send(add(1, 70))
    // Well inside DynamoDB's 400 KB, with every one of them placed.
    expect(JSON.stringify(t.w.states.get(`${GM}/${G1}`)).length).toBeLessThan(60_000)
  })
})

describe('taking enemies off, putting them back and resetting', () => {
  it('takes one of the map’s own off this Game’s stage, and puts it back hidden where it stood', async () => {
    const t = await table()
    t.w.addGame(G2, [ANA])
    await t.send({ stage: { sceneId: null, mapId: MAP } }, G2)
    await t.send({ move: { piece: 'e:one', to: 45 } })
    await t.send(show(['e:one', 'e:two']))
    const { body } = await t.send(remove('e:one'))
    expect(body.pieces.some((p: Sent) => p.id === 'e:one')).toBe(false)
    expect(body.enemies.removed).toEqual([{ id: 'e:one', name: `${own.name} 1` }])
    const gone = await t.view(ANA)
    expect(gone.text).not.toContain('e:one')
    // Its twin keeps its name.
    expect(gone.body.pieces.find((p: Sent) => p.id === 'e:two').name).toBe(`${own.name} 2`)
    // The map and another Game on it are as they were.
    expect(t.unchanged()).toBe(true)
    expect((await t.view(GM, G2)).body.pieces.find((p: Sent) => p.id === 'e:one')).toMatchObject({ at: 30 })
    expect((await t.post(show(['e:one']))).status).toBe(400)
    // Nobody is there now, so another may stand there.
    await t.send({ move: { piece: 'e:two', to: 45 } })

    const back = (await t.send(restore('e:one'))).body
    const one = back.pieces.find((p: Sent) => p.id === 'e:one')
    expect(one).toMatchObject({ name: `${own.name} 1`, shown: false })
    expect(distance(grid, 45, one.at)).toBe(1)
    expect(back.enemies.removed).toEqual([])
    expect((await t.view(ANA)).text).not.toContain('e:one')
  })

  it('lets go of whoever it was linked to', async () => {
    const t = await table()
    const link = pieceRulesOf('emberreach')!.marks.find(m => m.type === 'link')!.id
    await t.send({ mark: { piece: 'e:one', mark: link, value: `c:${ANA_CHARACTER}` } })
    const { body } = await t.send(remove('e:one'))
    expect(body.pieces.find((p: Sent) => p.id === `c:${ANA_CHARACTER}`).links).toEqual({})
    expect(JSON.stringify(t.w.states.get(`${GM}/${G1}`)!.places![MAP]![`c:${ANA_CHARACTER}`])).not.toContain('e:one')
  })

  it('resets every enemy to the saved map and leaves the characters where they are', async () => {
    const t = await table()
    const start = await t.entities()
    await t.send({ move: { piece: `c:${ANA_CHARACTER}`, to: 99 } })
    await t.send(add(2, 70))
    await t.send(remove('e:two'))
    await t.send({ move: { piece: 'e:one', to: 5 } })
    await t.send(show(['e:one']))
    const { body } = await t.send(reset)
    expect(await t.entities()).toEqual(start)
    expect(body.enemies).toMatchObject({ removed: [], room: mapData.limits.addedTokens })
    expect(body.pieces.find((p: Sent) => p.id === `c:${ANA_CHARACTER}`).at).toBe(99)
    expect(await t.entities(ANA)).toEqual([])
  })

  it('forgets all of it when the adventure ends', async () => {
    const t = await table()
    await t.send(add(2, 70))
    await t.send(remove('e:two'))
    const { rev } = (await t.view()).body
    expect((await t.w.call('POST', `/games/${G1}/live/end`, GM, { rev })).status).toBe(200)
    expect(t.w.states.get(`${GM}/${G1}`)!.places).toEqual({})
  })
})

describe('who may', () => {
  it('refuses every one of them from a player, alike for what is there and what isn’t, and from a stranger', async () => {
    const t = await table()
    const [id] = added((await t.send(add(1, 70))).body.pieces).map(p => p.id)
    await t.send(remove('e:two'))
    const state = structuredClone(t.w.states.get(`${GM}/${G1}`))
    const answers = new Set<string>()
    for (const change of [add(1, 70), add(1, 70, 'nobody'), remove('e:one'), remove(id!), remove('e:nothing'), restore('e:two'), restore('e:nothing'), reset, { fight: { do: 'enter', tokens: [id] } }]) {
      const no = await t.post(change, ANA)
      expect(no.status, JSON.stringify(change)).toBe(403)
      if ('pieces' in change) answers.add(no.text)
      expect((await t.post(change, 'sub-eve-0004')).status).toBe(404)
    }
    expect(answers.size).toBe(1)
    expect(t.w.states.get(`${GM}/${G1}`)).toEqual(state)
  })

  it('never mentions a hidden or removed one in any answer a player gets, nor in the GM’s look at their view', async () => {
    const t = await table()
    const [id] = added((await t.send(add(1, 70, ready.id))).body.pieces).map(p => p.id)
    await t.send(remove('e:two'))
    const answers = [
      await t.view(ANA), await t.view(BEN), await t.w.call('GET', `/games/${G1}/live?as=player`, GM),
      await t.w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, move: { piece: `c:${ANA_CHARACTER}`, to: 99 } }),
      await t.post({ move: { piece: `c:${ANA_CHARACTER}`, to: 99 } }, ANA),
      await t.w.call('GET', `/games/${G1}/stage/map`, ANA),
    ]
    expect(answers.map(a => a.status)).toEqual([200, 200, 200, 409, 200, 200])
    for (const a of answers) for (const secret of [id!, 'e:two', 'e:one', ready.name, ready.id, own.name, 'toBring', 'removed']) expect(a.text).not.toContain(secret)
  })

  it('lets the GM set the map up between sessions and before the first', async () => {
    for (const status of ['new', 'paused'] as const) {
      const t = await table({ status })
      await t.send(add(1, 70))
      await t.send(remove('e:one'))
      await t.send(reset)
    }
  })
})

describe('in a fight', () => {
  const start = (...tokens: string[]) => ({ fight: { do: 'start', foes: [], tokens, setup: {} } })
  const enter = (...tokens: string[]) => ({ fight: { do: 'enter', tokens } })
  type Entity = { id: string; name: string; inPlay: boolean; side: string }
  const foes = (body: { fight: { entities: Entity[]; sides: string[] } }) => body.fight.entities.filter(e => e.side === body.fight.sides[1])

  it('brings an added one in, by its own token, and it takes turns from the next round', async () => {
    const t = await table()
    t.w.deps.live!.rng = () => 0.5
    await t.send(start('e:one', 'e:two'))
    const { body } = await t.send(add(2, 70))
    const [a, b] = added(body.pieces).map(p => p.id)
    // Adding alone puts nobody in the fight: everyone sees who is.
    expect(foes(body)).toHaveLength(2)
    expect(body.enemies.toBring.map((x: { id: string }) => x.id)).toEqual(['e:spy', a, b])
    expect((await t.view(ANA)).text).not.toContain(`${own.name} 3`)

    const now = (await t.send(enter(a!))).body
    const third = foes(now).find(e => e.name === `${own.name} 3`)!
    expect(now.fight.tokens[third.id]).toBe(a)
    expect(now.enemies.toBring.map((x: { id: string }) => x.id)).toEqual(['e:spy', b])
    expect(now.fight.hands.flatMap((h: { members: string[] }) => h.members)).not.toContain(third.id)
    expect(t.w.logLines().at(-1)).toBe(`${own.name} 3 joins the fight`)
    // A player sees who joined, not that it has a token.
    const seen = await t.view(ANA)
    expect(foes(seen.body).map(e => e.name)).toContain(third.name)
    expect(seen.text).not.toContain(a)

    // The round is played out, and the next deals it in.
    let live = now
    const step = async (fight: object) => { live = (await t.send({ fight })).body }
    for (let i = 0; i < 200 && live.fight.round === 1; i++) {
      const { can, active } = live.fight
      if (can.draw.length) await step({ do: 'draw', hand: can.draw[0] })
      else if (active) await step({ do: 'endTurn' })
      else if (can.begin.length) await step({ do: 'begin', entity: can.begin[0] })
      else if (can.finish) await step({ do: 'finish' })
      else if (can.play.length) await step({ do: 'play', hand: can.play[0].hand, card: can.play[0].card })
      else await step({ do: 'endRound' })
    }
    expect(live.fight.round).toBe(2)
    expect(live.fight.hands.flatMap((h: { members: string[] }) => h.members)).toContain(third.id)
  })

  it('brings in a kind that wasn’t there, from the bestiary', async () => {
    const t = await table()
    await t.send(start('e:one'))
    const [a] = added((await t.send(add(1, 70, ready.id))).body.pieces).map(p => p.id)
    const { body } = await t.send(enter(a!))
    expect(foes(body).map(e => e.name)).toEqual([own.name, ready.name])
  })

  it('gives everyone in it a name of its own, and keeps a token’s own name with the GM', async () => {
    const t = await table({}, [{ id: 'boss', kind: 'entity', type, at: [80, 1], ref: { foe: own.id }, name: 'Secret Heir' }])
    await t.send(start('e:one'))
    const { body } = await t.send(enter('e:two', 'e:boss'))
    const names = foes(body).map(e => e.name)
    expect(new Set(names).size).toBe(3)
    expect(names).toContain(`${own.name} 2`)
    expect((await t.view(ANA)).text).not.toContain('Secret Heir')
  })

  it('refuses one already in it, one that is no foe here, and any with no fight', async () => {
    const t = await table()
    expect((await t.post(enter('e:one'))).status).toBe(400)
    await t.send(start('e:one'))
    for (const bad of [enter('e:one'), enter('e:nobody'), enter(`c:${ANA_CHARACTER}`), enter()]) expect((await t.post(bad)).status).toBe(400)
  })

  it('takes one out of the fight with its token, tells the table, and doesn’t mark it as defeated when it is put back', async () => {
    const t = await table()
    await t.send(start('e:one', 'e:two'))
    const { body } = await t.send(remove('e:one'))
    expect(foes(body).filter(e => e.inPlay)).toHaveLength(1)
    expect(Object.values(body.fight.tokens)).not.toContain('e:one')
    expect(t.w.logLines().at(-1)).toBe(`${own.name} 1 leaves the fight`)
    expect(foes((await t.view(ANA)).body).filter(e => e.inPlay)).toHaveLength(1)
    const back = (await t.send(restore('e:one'))).body
    expect(back.pieces.find((p: Sent) => p.id === 'e:one').flags).toEqual([])
    expect(back.enemies.toBring.map((x: { id: string }) => x.id)).toEqual(['e:one', 'e:spy'])
    // And it may come in again.
    expect(foes((await t.send(enter('e:one'))).body).filter(e => e.inPlay)).toHaveLength(2)
  })

  it('ends the fight when the last of them goes', async () => {
    const t = await table()
    await t.send(start('e:one'))
    const { body } = await t.send(remove('e:one'))
    expect(body.fight).toBeNull()
    expect(body.ended.text).toBe('The characters win')
  })

  it('takes the added ones out with a reset, and leaves the map’s own in it', async () => {
    const t = await table()
    await t.send(start('e:one'))
    const [a] = added((await t.send(add(1, 70))).body.pieces).map(p => p.id)
    await t.send(enter(a!))
    const { body } = await t.send(reset)
    expect(foes(body).map(e => e.inPlay)).toEqual([true, false])
    expect(body.fight.tokens['grubbin']).toBe('e:one')
  })

  it('waits for the next session to take a fighter off, but not one that isn’t in it', async () => {
    const t = await table()
    await t.send(start('e:one'))
    const state = t.w.states.get(`${GM}/${G1}`)!
    t.w.states.set(`${GM}/${G1}`, { ...state, play: { ...state.play!, status: 'paused' } })
    expect((await t.post(remove('e:one'))).status).toBe(400)
    await t.send(remove('e:two'))
  })

  it('takes a defeated one away without a word about the fight', async () => {
    const t = await table()
    await t.send(start('e:one', 'e:two'))
    await t.send({ fight: { do: 'correct', entity: 'grubbin-1', property: 'grit', value: 0 } })
    const lines = t.w.logLines().length
    const { body } = await t.send(remove('e:one'))
    expect(Object.values(body.fight.tokens)).not.toContain('e:one')
    expect(t.w.logLines()).toHaveLength(lines)
  })
})

describe('in a made-up game with its own enemies', () => {
  it('adds its own kinds under its own names, and lets tokens share a hex where it says so', () => {
    const base = findGameSet('emberreach')!
    const foeType = base.types.find(t => t.id === type)!
    const off = registerGameSet({
      ...base, id: 'made-up',
      types: [...base.types.filter(t => t.kind !== 'entity'), { ...foeType, id: 'raider', label: 'Raider', ref: { ...foeType.ref!, field: 'crew' } }, { ...foeType, id: 'old-raider', label: 'Old', retired: true, ref: { ...foeType.ref!, field: 'crew' } }, { ...foeType, id: 'trader', label: 'Trader', ref: { ...foeType.ref!, field: 'folk' } }],
      pieces: { ...(base.pieces as object), names: { crew: 'enemies', folk: 'npcs' }, occupancy: { shared: true, pass: 'any' } },
    })
    const offLibrary = registerLibrary('made-up', { enemies: { hint: '', entries: [{ id: 'corsair', name: 'Corsair', levelMin: 1, levelMax: 1, tags: [] } as never] }, npcs: { hint: '', entries: [] } })
    try {
      const rules = pieceRulesOf('made-up')!
      expect(addableTypes(rules, 'made-up').map(t => t.id)).toEqual(['raider'])
      const map = { ...grid, gameSet: 'made-up', objects: [] } as unknown as PieceMap
      const run = (places: Record<string, Place>, req: Parameters<typeof applyPiecesRequest>[0]) => {
        let n = 0
        return applyPiecesRequest(req, { rules, map, gameSet: 'made-up', places, cast: null, spare: 9, newId: () => String(++n).padStart(8, '0'), ...mapPieces(rules, map, places, [], null, 'made-up') }).places
      }
      const places = run({}, { do: 'add', type: 'raider', id: 'corsair', count: 2, at: 40 })
      const pieces = allPieces(rules, map, places, [], null, 'made-up')
      expect(pieces.map(p => p.name)).toEqual(['Corsair 1', 'Corsair 2'])
      expect(new Set(pieces.map(p => p.at)).size).toBe(2)
      expect(allPieces(rules, map, run(places, { do: 'add', type: 'raider', id: 'corsair', count: 1, at: 40 }), [], null, 'made-up').map(p => p.at).filter(at => at === 40)).toHaveLength(2)
      expect(() => run({}, { do: 'add', type: 'old-raider', id: 'corsair', count: 1, at: 40 })).toThrow("can't be added")
      expect(() => run({}, { do: 'add', type: 'trader', id: 'corsair', count: 1, at: 40 })).toThrow("can't be added")
    } finally { off(); offLibrary() }
  })
})
