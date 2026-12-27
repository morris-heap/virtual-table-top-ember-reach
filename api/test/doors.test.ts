// Doors at the live table (VTTER-209): opened, shut, unlocked and found in a Game, while the map stays as it was saved. A player
// never learns of a door nobody has found, nor what a lock asks for.
import { describe, expect, it } from 'vitest'
import { edgeBetween } from '../../app/src/engine/hex.ts'
import { gameSetOf } from '../../app/src/engine/gameSets.ts'
import { pieceRulesOf } from '../../app/src/engine/pieces.ts'
import { ANA, ANA_CHARACTER, BEN, BEN_CHARACTER, G1, GM, world } from './live-world.ts'

const MAP = '33333333-3333-4333-8333-333333333333'
const grid = { width: 12, height: 12 }
const hex = (col: number, row: number) => row * grid.width + col
const edge = (a: number, b: number) => [edgeBetween(grid, a, b)!, 1]
const HERE = hex(5, 6)
const NORTH = hex(5, 5)
const SOUTH = hex(5, 7)
const SECRET = hex(5, 3)
const AWAY = hex(10, 10)
const lock = gameSetOf('emberreach').properties.find(p => p.effect === 'lock')!
const DC = 13
const me = `c:${ANA_CHARACTER}`

/** What a d20 shows for an rng that always gives this. */
const D20 = (face: number) => (face - 0.5) / 20

async function table() {
  const w = world()
  let face = 10
  w.deps.live!.rng = () => D20(face)
  const map = {
    id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', ...grid, createdAt: 'x', updatedAt: 'x',
    objects: [
      { id: 'floor', kind: 'space', type: 'rock-floor', at: [hex(0, 4), 96] },
      { id: 's', kind: 'portal', type: 'start', at: [hex(2, 10), 1] },
      { id: 'plain', kind: 'portal', type: 'door', name: 'Plain door', at: edge(HERE, NORTH) },
      { id: 'iron', kind: 'portal', type: 'gate', name: 'Iron gate', at: edge(HERE, SOUTH), props: { [lock.name]: { ...lock.default as object, dc: DC } } },
      { id: 'vault', kind: 'enclosure', type: 'room', name: 'The Vault', at: [hex(3, 2), 5, hex(3, 3), 5], props: { hidden: 12 } },
      { id: 'panel', kind: 'portal', type: 'secret-door', name: 'Loose panel', on: 'vault', at: edge(hex(5, 4), SECRET) },
      { id: 'pit', kind: 'static', type: 'spike-pit', name: 'Deep pit', at: [hex(8, 8), 1] },
      { id: 'p1', kind: 'portal', type: 'magic-portal', at: [hex(7, 6), 1], links: ['p2'] },
      { id: 'p2', kind: 'portal', type: 'magic-portal', at: [hex(1, 6), 1], links: ['p1'] },
      { id: 'one', kind: 'entity', type: 'foe', at: [hex(11, 11), 1], ref: { foe: 'grubbin' } },
    ],
  }
  const saved = JSON.stringify(map)
  w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
  const view = async (who: string) => w.call('GET', `/games/${G1}/live`, who)
  const post = async (who: string, change: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view(GM)).body.rev, ...change })
  const send = async (who: string, change: object) => {
    const r = await post(who, change)
    expect(r.status, r.text).toBe(200)
    return r
  }
  const refused = async (who: string, change: object, why: RegExp, status = 400) => {
    const r = await post(who, change)
    expect(r.status, r.text).toBe(status)
    expect(r.body.error).toMatch(why)
  }
  await send(GM, { stage: { sceneId: null, mapId: MAP } })
  await send(GM, { move: { piece: me, to: HERE } })
  await send(GM, { move: { piece: `c:${BEN_CHARACTER}`, to: AWAY } })
  const door = async (who: string, id: string) => (await view(who)).body.doors.find((d: { id: string }) => d.id === id)
  const at = async (piece = me) => (await view(GM)).body.pieces.find((p: { id: string }) => p.id === piece).at
  const roll = async (n: number, who = ANA, characterId = ANA_CHARACTER) => {
    face = n
    const [prompt] = (await view(who)).body.calls.prompts
    return send(who, { check: { do: 'roll', n: prompt.n, characterId } })
  }
  const turnOf = async (entity: string) => {
    for (let n = 0; n < 60; n++) {
      const { fight } = (await view(GM)).body
      if (fight.active === entity) return
      const { can } = fight
      const next = can.draw.length ? { do: 'draw', hand: can.draw[0] }
        : can.begin.length ? { do: 'begin', entity: can.begin.includes(entity) ? entity : can.begin[0] }
          : fight.active ? { do: 'endTurn' } : can.finish ? { do: 'finish' }
            : can.play.length ? { do: 'play', hand: can.play[0].hand, card: can.play[0].card } : { do: 'endRound' }
      await send(GM, { fight: next })
    }
    throw new Error(`${entity} never had a turn`)
  }
  const stage = async (who: string) => (await w.call('GET', `/games/${G1}/stage/map`, who))
  return { w, view, post, send, refused, door, at, roll, turnOf, stage, unchanged: () => JSON.stringify(map) === saved }
}
const act = (id: string, does: string) => ({ openable: { id, do: does } })
const move = (to: number, piece = me) => ({ move: { piece, to } })

describe('opening and shutting', () => {
  it('lets a character beside an unlocked door open it, and everyone go through, until it is shut', async () => {
    const t = await table()
    expect(await t.door(ANA, 'plain')).toEqual({ id: 'plain', label: 'Plain door', open: false, barred: false, can: ['open'] })
    const sent = await t.send(ANA, act('plain', 'open'))
    expect(sent.body.doors.find((d: { id: string }) => d.id === 'plain')).toMatchObject({ open: true, can: ['shut'] })
    expect(t.w.logLines().at(-1)).toBe('Ash opens Plain door')
    expect((await t.door(BEN, 'plain'))).toMatchObject({ open: true, can: [] })
    await t.send(ANA, move(NORTH))
    await t.send(ANA, act('plain', 'shut'))
    expect(await t.door(BEN, 'plain')).toMatchObject({ open: false })
    expect(t.unchanged()).toBe(true)
  })

  it('refuses a player who is not beside it, one that is locked, and what only the GM does', async () => {
    const t = await table()
    await t.refused(BEN, act('plain', 'open'), /beside it/)
    await t.refused(ANA, act('plain', 'shut'), /shut already/)
    await t.refused(ANA, act('iron', 'open'), /locked/)
    await t.refused(ANA, act('plain', 'try'), /isn't locked/)
    for (const does of ['unlock', 'lock', 'reveal', 'hide']) await t.refused(ANA, act('iron', does), /Only the Game Master/, 403)
    await t.refused(ANA, act('floor', 'open'), /doesn't open/)
    await t.refused(ANA, act('../x', 'open'), /openable\.id/)
    await t.refused(ANA, act('plain', 'smash'), /openable\.do/)
  })

  it('lets the GM open, unlock and lock any door from anywhere', async () => {
    const t = await table()
    await t.send(GM, act('iron', 'unlock'))
    expect(await t.door(ANA, 'iron')).toMatchObject({ barred: false, can: ['open'] })
    await t.send(GM, act('iron', 'lock'))
    expect(await t.door(ANA, 'iron')).toMatchObject({ barred: true, can: ['try'] })
    await t.send(GM, act('iron', 'open'))
    expect(await t.door(ANA, 'iron')).toMatchObject({ open: true, barred: false })
    await t.refused(GM, act('plain', 'lock'), /can't be locked/)
  })

  it('waits while the session is paused, for players', async () => {
    const t = await table()
    await t.w.call('POST', `/games/${G1}/live/pause`, GM, { rev: (await t.view(GM)).body.rev })
    expect((await t.door(ANA, 'plain')).can).toEqual([])
    await t.refused(ANA, act('plain', 'open'), /Paused/, 403)
    await t.send(GM, act('plain', 'open'))
  })

  it('is forgotten when the adventure ends', async () => {
    const t = await table()
    await t.send(ANA, act('plain', 'open'))
    await t.w.call('POST', `/games/${G1}/live/end`, GM, { rev: (await t.view(GM)).body.rev })
    expect([...t.w.states.values()][0].doors).toEqual({})
  })
})

describe('a locked door', () => {
  it('asks for the lock\'s own Test, and opens on a success', async () => {
    const t = await table()
    const r = await t.send(ANA, act('iron', 'try'))
    expect(r.body.calls.prompts).toMatchObject([{ attribute: 'Grace', skill: 'Sleight', characterId: ANA_CHARACTER }])
    expect(r.body.calls.prompts[0]).not.toHaveProperty('target')
    expect((await t.view(BEN)).body.calls.prompts).toEqual([])
    expect((await t.view(GM)).body.calls.called[0]).toMatchObject({ dc: DC, label: `${pieceRulesOf('emberreach')!.doors!.tryLock}: Iron gate` })
    await t.refused(ANA, act('iron', 'try'), /already trying/)
    await t.roll(19)
    expect(await t.door(BEN, 'iron')).toMatchObject({ open: true, barred: false })
    expect(t.w.logLines()).toContain('Iron gate is unlocked and open')
    await t.send(ANA, move(SOUTH))
  })

  it('stays locked on a failure, and anyone may try again', async () => {
    const t = await table()
    await t.send(ANA, act('iron', 'try'))
    await t.roll(2)
    expect(await t.door(ANA, 'iron')).toMatchObject({ open: false, barred: true, can: ['try'] })
    expect(t.w.logLines()).toContain('Iron gate stays locked')
    await t.send(GM, move(SOUTH, `c:${BEN_CHARACTER}`))
    await t.send(BEN, act('iron', 'try'))
    await t.send(ANA, act('iron', 'try'))
    // Ben's opens it at a cost, and Ana's is over.
    await t.roll(DC - 1, BEN, BEN_CHARACTER)
    expect(await t.door(ANA, 'iron')).toMatchObject({ open: true })
    expect((await t.view(ANA)).body.calls.prompts).toEqual([])
  })

  it('never sends a player what the lock asks for', async () => {
    const t = await table()
    for (const who of [ANA, BEN]) {
      const map = await t.stage(who)
      expect(map.body.objects.find((o: { id: string }) => o.id === 'iron').props).toEqual({ [lock.name]: true })
      expect(JSON.stringify((await t.view(who)).body.doors)).not.toContain(String(DC))
    }
    expect((await t.stage(GM)).body.objects.find((o: { id: string }) => o.id === 'iron').props[lock.name]).toMatchObject({ dc: DC })
  })
})

describe('in a fight', () => {
  const spent = (r: { body: { fight: { turn: { spends: { id: string; left: number }[] } | null } } }) => Object.fromEntries((r.body.fight.turn?.spends ?? []).map(s => [s.id, s.left]))
  const fight = async () => {
    const t = await table()
    await t.send(GM, { fight: { do: 'start', foes: [], tokens: ['e:one'], setup: {} } })
    return t
  }

  it('opens a door for free and tries a lock for an Action, on their own turn alone', async () => {
    const t = await fight()
    await t.turnOf('grubbin')
    expect((await t.door(ANA, 'plain')).can).toEqual([])
    await t.refused(ANA, act('plain', 'open'), /on your turn/)
    await t.refused(ANA, act('iron', 'try'), /on your turn/)
    await t.turnOf(ANA_CHARACTER)
    const before = spent(await t.view(ANA))
    expect(spent(await t.send(ANA, act('plain', 'open')))).toEqual(before)
    const tried = await t.send(ANA, act('iron', 'try'))
    expect(spent(tried)).toEqual({ ...before, actions: before.actions - 1 })
    await t.roll(2)
    expect((await t.door(ANA, 'iron')).can).toEqual([])
    await t.refused(ANA, act('iron', 'try'), /nothing left/)
  })

  it('is not offered among the actions while a map is up, because its door offers it', async () => {
    const t = await fight()
    await t.turnOf(ANA_CHARACTER)
    const actions = async () => (await t.view(ANA)).body.fight.can.actions.map((a: { action: string }) => a.action)
    expect(await actions()).not.toContain('pick-lock')
    await t.send(GM, { stage: { sceneId: null, mapId: null } })
    expect(await actions()).toContain('pick-lock')
  })
})

describe('what is hidden', () => {
  const secrets = ['panel', 'Loose panel', 'vault', 'The Vault', 'Deep pit']

  it('is never sent to a player, and refused as if it wasn\'t there', async () => {
    const t = await table()
    await t.send(GM, move(hex(5, 4)))
    const seen = await t.view(ANA)
    for (const word of secrets) {
      expect(seen.text).not.toContain(word)
      expect((await t.stage(ANA)).text).not.toContain(word)
    }
    const [real, none] = [await t.post(ANA, act('panel', 'open')), await t.post(ANA, act('nothing', 'open'))]
    expect([real.status, real.text]).toEqual([none.status, none.text])
    expect(await t.door(GM, 'panel')).toMatchObject({ hidden: true, open: false })
    expect(await t.door(GM, 'pit')).toEqual({ id: 'pit', label: 'Deep pit', hidden: true, can: ['reveal'] })
  })

  it('shows to everyone once the GM reveals it, the room behind it only once it is open', async () => {
    const t = await table()
    await t.send(GM, move(hex(5, 4)))
    const rev = (await t.view(ANA)).body.stage
    await t.send(GM, act('panel', 'reveal'))
    const now = (await t.view(BEN)).body.stage
    expect(now.rev).toBe(rev.rev)
    expect(now.found).toBeGreaterThan(rev.rev)
    for (const who of [ANA, BEN]) {
      expect((await t.stage(who)).text).toContain('Loose panel')
      expect((await t.stage(who)).text).not.toMatch(/The Vault|vault/)
    }
    await t.refused(ANA, move(SECRET), /blocked/)
    await t.send(ANA, act('panel', 'open'))
    expect((await t.stage(BEN)).text).toContain('The Vault')
    await t.send(ANA, move(SECRET))
    expect(await t.at()).toBe(SECRET)
    expect(t.unchanged()).toBe(true)
  })

  it('can be hidden again, and says nothing in the log', async () => {
    const t = await table()
    await t.send(GM, act('pit', 'reveal'))
    expect((await t.stage(ANA)).text).toContain('Deep pit')
    const lines = t.w.logLines().length
    await t.send(GM, act('pit', 'hide'))
    expect((await t.stage(ANA)).text).not.toContain('Deep pit')
    expect(t.w.logLines()).toHaveLength(lines)
  })
})

describe('a linked magic portal', () => {
  it('brings a player who ends a Move on it out at its partner, and leaves the GM\'s token where it was put', async () => {
    const t = await table()
    await t.send(ANA, move(hex(7, 6)))
    expect(await t.at()).toBe(hex(1, 6))
    await t.send(GM, move(hex(7, 6)))
    expect(await t.at()).toBe(hex(7, 6))
    // Through the one they stand on, they come out and stay out.
    await t.send(ANA, move(hex(1, 6)))
    expect(await t.at()).toBe(hex(1, 6))
  })

  it('puts them in the nearest free hex when someone stands there', async () => {
    const t = await table()
    await t.send(GM, move(hex(1, 6), `c:${BEN_CHARACTER}`))
    await t.send(ANA, move(hex(7, 6)))
    const out = await t.at()
    expect(out).not.toBe(hex(7, 6))
    expect(out).not.toBe(hex(1, 6))
  })
})
