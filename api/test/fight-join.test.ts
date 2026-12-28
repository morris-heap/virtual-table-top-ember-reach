// Fighters added to a fight under way and taken out of it (VTTER-353): foes on the map or off it, a character who came late and
// allies. Only the GM may, nobody is in it twice, and players learn only that someone joined.
import { describe, expect, it } from 'vitest'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import { libraryOf } from '../../app/src/engine/library.ts'
import { addableTypes, pieceRulesOf } from '../../app/src/engine/pieces.ts'
import { ANA, ANA_CHARACTER, BEN, BEN_CHARACTER, G1, GM, world } from './live-world.ts'
import { nextMove } from './next-move.ts'

const MAP = '33333333-3333-4333-8333-333333333333'
const own = pocketwarden.enemies.find(e => e.id === 'grubbin')!
const ready = libraryOf('emberreach')!.enemies.entries.find(e => !pocketwarden.enemies.some(x => x.id === e.id))!
const type = addableTypes(pieceRulesOf('emberreach')!, 'emberreach')[0]!.id
type Entity = { id: string; name: string; inPlay: boolean; side: string }
type Sent = { id: string; name: string; shown?: boolean; flags: string[] }

async function table({ map: withMap = true, late = false } = {}) {
  const w = world()
  w.deps.live!.rng = () => 0.5
  const foe = (id: string, at: number, extra: object = {}) => ({ id, kind: 'entity', type, at: [at, 1], ref: { foe: own.id }, ...extra })
  const map = {
    id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', width: 12, height: 12, createdAt: 'x', updatedAt: 'x',
    objects: [{ id: 'ground', kind: 'space', type: 'earth', at: [0, 144] }, { id: 's', kind: 'portal', type: 'start', at: [98, 1] }, foe('one', 30), foe('two', 33), foe('spy', 60, { name: 'The Spy', gmOnly: true })],
  }
  w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
  const view = async (who = GM) => w.call('GET', `/games/${G1}/live`, who)
  const post = async (change: object, who = GM) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view()).body.rev, ...change })
  const send = async (change: object) => {
    const r = await post(change)
    expect(r.status, r.text).toBe(200)
    return r.body
  }
  const bring = (gameId: string, who: string, id: string | null) => w.deps.games.setCharacter(who, gameId, id)
  if (late) await bring(G1, BEN, null)
  if (withMap) await send({ stage: { sceneId: null, mapId: MAP } })
  await send({ fight: withMap ? { do: 'start', foes: [], tokens: ['e:one'], show: true, setup: {} } : { do: 'start', foes: [{ id: own.id, count: 1 }], setup: {} } })
  if (late) await bring(G1, BEN, BEN_CHARACTER)
  return { w, view, post, send, stored: () => w.states.get(`${GM}/${G1}`)! }
}
const enter = (more: object) => ({ fight: { do: 'enter', ...more } })
const leave = (entity: string) => ({ fight: { do: 'leave', entity } })
const foes = (body: { fight: { entities: Entity[]; sides: string[] } }) => body.fight.entities.filter(e => e.side === body.fight.sides[1] && e.inPlay)

describe('foes who weren’t on the map', () => {
  it('brings two from the bestiary in with one change, with no token', async () => {
    const t = await table()
    const body = await t.send(enter({ foes: [{ id: ready.id, count: 2 }] }))
    expect(foes(body).slice(1).map(e => e.name)).toEqual([`${ready.name} 1`, `${ready.name} 2`])
    expect(Object.values(body.fight.tokens)).toContain('e:one')
    expect(body.pieces.filter((p: Sent) => p.id.startsWith('a:'))).toEqual([])
    expect(body.fight.order.joining).toEqual(foes(body).slice(1).map(e => e.id))
    expect(t.w.logLines().at(-1)).toBe(`${ready.name} 1, ${ready.name} 2 join the fight`)
    expect((await t.view(ANA)).body.lastChange.what).toBe(`${ready.name} 1, ${ready.name} 2 join the fight`)
  })

  it('puts them on the map in the same change, shown, and one undo takes back both', async () => {
    const t = await table()
    const before = structuredClone(t.stored())
    const body = await t.send(enter({ foes: [{ id: ready.id, count: 2 }, { id: own.id, count: 1 }], place: { type, at: 70 }, show: true }))
    const placed = body.pieces.filter((p: Sent) => p.id.startsWith('a:'))
    expect(placed.map((p: Sent) => p.shown)).toEqual([true, true, true])
    expect(new Set(placed.map((p: { at: number }) => p.at)).size).toBe(3)
    expect(placed.every((p: Sent) => Object.values(body.fight.tokens).includes(p.id))).toBe(true)
    expect(foes(body)).toHaveLength(4)
    expect((await t.view(ANA)).body.pieces.filter((p: Sent) => p.id.startsWith('a:'))).toHaveLength(3)

    expect(body.undo.label).toBe('Foes join the fight')
    await t.send({ undo: { n: body.undo.n } })
    expect(t.stored().places).toEqual(before.places)
    expect(t.stored().fight!.state.entities).toEqual(before.fight!.state.entities)
    expect(t.stored().fight!.tokens).toEqual(before.fight!.tokens)
  })

  it('works with no map up, and can’t place anyone then', async () => {
    const t = await table({ map: false })
    expect((await t.view()).body.joining.tokens).toBeUndefined()
    expect(foes(await t.send(enter({ foes: [{ id: own.id, count: 1 }] })))).toHaveLength(2)
    expect((await t.post(enter({ foes: [{ id: own.id, count: 1 }], place: { type, at: 70 } }))).status).toBe(400)
  })

  it('holds a fight to its limit, and says so, however they come', async () => {
    const t = await table()
    await t.send(enter({ foes: [{ id: ready.id, count: 20 }, { id: own.id, count: 18 }] }))
    for (const more of [{ foes: [{ id: own.id, count: 2 }] }, { foes: [{ id: own.id, count: 1 }], tokens: ['e:two'] }, { foes: [{ id: own.id, count: 2 }], place: { type, at: 70 } }]) {
      const no = await t.post(enter(more))
      expect(no.status).toBe(400)
      expect(no.text).toContain('holds at most 40 foes')
    }
    expect((await t.view()).body.pieces.filter((p: Sent) => p.id.startsWith('a:'))).toEqual([])
    await t.send(enter({ foes: [{ id: own.id, count: 1 }] }))
    // Inside DynamoDB's 400 KB.
    expect(JSON.stringify(t.stored()).length).toBeLessThan(250_000)
  })
})

describe('foes on the map', () => {
  it('shows a hidden one to the players as it joins, and refuses one that is GM only', async () => {
    const t = await table()
    expect((await t.view()).body.joining.tokens.map((x: Sent & { skip?: string }) => [x.id, x.skip])).toEqual([['e:two', undefined], ['e:spy', 'concealed']])
    const no = await t.post(enter({ tokens: ['e:two', 'e:spy'], show: true }))
    expect(no.status).toBe(400)
    expect(foes((await t.view()).body)).toHaveLength(1)
    await t.send(enter({ tokens: ['e:two'], show: true }))
    expect((await t.view(ANA)).body.pieces.map((p: Sent) => p.id)).toContain('e:two')
    expect((await t.post(enter({ tokens: ['e:two'] }))).status).toBe(400)
  })

  it('takes one out and leaves its token there, not marked, for it to come back', async () => {
    const t = await table()
    const [, two] = foes(await t.send(enter({ tokens: ['e:two'], show: true })))
    const body = await t.send(leave(two!.id))
    expect(foes(body)).toHaveLength(1)
    expect(body.fight.order.joining).toBeUndefined()
    expect(body.pieces.find((p: Sent) => p.id === 'e:two')).toMatchObject({ shown: true, flags: [] })
    expect(t.w.logLines().at(-1)).toBe(`${two!.name} leaves the fight`)
    expect(foes(await t.send(enter({ tokens: ['e:two'] })))).toHaveLength(2)
  })

  it('ends the fight when the last foe is taken out, and refuses anyone who is no foe in it', async () => {
    const t = await table()
    const [one] = foes((await t.view()).body)
    for (const bad of [ANA_CHARACTER, 'nobody', 'e:one']) expect((await t.post(leave(bad))).status).toBe(400)
    const body = await t.send(leave(one!.id))
    expect(body.fight).toBeNull()
    expect(body.ended.text).toBe('The characters win')
    expect(body.joining).toBeUndefined()
    expect((await t.post(enter({ tokens: ['e:two'] }))).status).toBe(400)
  })
})

describe('a character who came late', () => {
  it('joins with their live values, holds out of the bag what they have, and plays from the next round', async () => {
    const t = await table({ late: true })
    const start = (await t.view()).body
    expect(start.joining.who).toEqual([{ id: BEN_CHARACTER, name: 'Bryn' }])
    expect(start.joining.when).toBe('next-round')
    await t.send({ character: { id: BEN_CHARACTER, set: { grit: 3 } } })
    const { tokens } = (await t.view()).body
    let live = await t.send(enter({ who: [BEN_CHARACTER] }))
    const bryn = live.fight.entities.find((e: Entity) => e.id === BEN_CHARACTER)
    expect(JSON.stringify(bryn.values)).toContain('3 / ')
    expect(live.characters.find((c: { characterId: string }) => c.characterId === BEN_CHARACTER).state.grit).toBe(3)
    expect(live.tokens.bag).toEqual(tokens.bag)
    expect(live.joining.who).toEqual([])
    expect(live.undo.label).toBe('Someone joins the fight')
    // Ben plays it, and nobody else but the GM may.
    expect((await t.view(BEN)).body.fight.entities.find((e: Entity & { mine: boolean }) => e.id === BEN_CHARACTER).mine).toBe(true)
    expect((await t.view(ANA)).body.fight.entities.find((e: Entity & { mine: boolean }) => e.id === BEN_CHARACTER).mine).toBe(false)
    expect((await t.post(enter({ who: [BEN_CHARACTER] }))).status).toBe(400)

    for (let i = 0; i < 200 && live.fight.round === 1; i++) live = await t.send({ fight: nextMove(live.fight) as object })
    expect(live.fight.round).toBe(2)
    expect(live.fight.order.joining).toBeUndefined()
    expect(live.fight.hands.flatMap((h: { members: string[] }) => h.members)).toContain(BEN_CHARACTER)
  })

  it('refuses someone who isn’t at the table', async () => {
    const t = await table()
    for (const who of [[ANA_CHARACTER], ['cccccccc-cccc-4ccc-8ccc-cccccccccccc'], [`ally:${ANA_CHARACTER}:grubbin`], [GM]]) expect((await t.post(enter({ who }))).status).toBe(400)
  })
})

describe('the turn being taken', () => {
  it('goes on as it was, whoever joins', async () => {
    const t = await table({ late: true })
    let live = (await t.view()).body
    for (let i = 0; i < 50 && !live.fight.active; i++) live = await t.send({ fight: nextMove(live.fight) as object })
    expect(live.fight.active).toBeTruthy()
    const after = await t.send(enter({ tokens: ['e:two'], foes: [{ id: ready.id, count: 2 }], who: [BEN_CHARACTER], show: true }))
    for (const k of ['active', 'round', 'turn', 'playing', 'hands']) expect(after.fight[k], k).toEqual(live.fight[k])
    expect(after.fight.order.turns).toEqual(live.fight.order.turns)
    expect(after.fight.order.joining).toHaveLength(4)
  })
})

describe('who may', () => {
  it('refuses a player alike whatever they name, and changes nothing', async () => {
    const t = await table({ late: true })
    const before = structuredClone(t.stored())
    const answers = new Set<string>()
    for (const more of [{ tokens: ['e:two'] }, { tokens: ['e:nobody'] }, { foes: [{ id: ready.id, count: 1 }] }, { foes: [{ id: 'nobody', count: 1 }], place: { type, at: 70 } }, { who: [BEN_CHARACTER] }]) {
      const no = await t.post(enter(more), ANA)
      expect(no.status).toBe(403)
      answers.add(no.text)
    }
    for (const id of [own.id, 'nobody']) expect((await t.post(leave(id), ANA)).status).toBe(403)
    expect(answers.size).toBe(1)
    expect(t.stored()).toEqual(before)
  })

  it('never sends a player who could join, a hidden token or a Cognito id', async () => {
    const t = await table({ late: true })
    // Joined with its token kept hidden.
    await t.send(enter({ tokens: ['e:two'] }))
    for (const who of [ANA, BEN]) {
      const seen = await t.view(who)
      expect(seen.body.joining).toBeUndefined()
      for (const secret of ['e:two', 'e:spy', 'The Spy', 'toBring', ready.name, GM, ANA, BEN]) expect(seen.text).not.toContain(secret)
    }
    expect((await t.w.call('GET', `/games/${G1}/live?as=player`, GM)).body.joining).toBeUndefined()
    const gm = await t.view()
    for (const secret of [GM, ANA, BEN]) expect(gm.text).not.toContain(secret)
  })

  it('refuses a request that names nobody, too many or nonsense', async () => {
    const t = await table()
    for (const bad of [{}, { tokens: [] }, { foes: [{ id: own.id, count: 21 }] }, { foes: [{ id: own.id, count: 0 }] }, { who: 'all' }, { tokens: ['e:two'], place: { type, at: 1 } }, { foes: [{ id: own.id, count: 1 }], place: { type: 'earth', at: 1 } }, { foes: [{ id: own.id, count: 1 }], place: { type, at: 999 } }]) {
      expect((await t.post(enter(bad))).status, JSON.stringify(bad)).toBe(400)
    }
  })

  it('waits for the session, like the rest of a fight', async () => {
    const t = await table()
    const { rev } = (await t.view()).body
    expect((await t.w.call('POST', `/games/${G1}/live/pause`, GM, { rev })).status).toBe(200)
    expect((await t.view()).body.joining).toBeUndefined()
    expect((await t.post(enter({ tokens: ['e:two'] }))).status).toBe(400)
  })
})
