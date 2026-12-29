// The GM takes back the last action in a fight (VTTER-337): the table goes back to exactly how it was, whatever the action set off,
// everyone hears of it, and no player is ever sent what is kept for it.
import { describe, expect, it } from 'vitest'
import pregens from '../../data/pregens.json'
import { maximaOf, type LiveState } from '../src/live.ts'
import { parseSheet } from '../src/sheet.ts'
import { ITEM_BYTES, itemBytes, keepUndo, KEPT_UNDO, stepsBack, takeSteps, UNDO_BYTES, undoLast } from '../src/undo.ts'
import { ANA, ANA_CHARACTER, BEN, BEN_CHARACTER, EVE, G1, GM, pile, world } from './live-world.ts'
import { nextMove } from './next-move.ts'

const MAP = '33333333-3333-4333-8333-333333333333'
const sheetOf = (name: string) => parseSheet(pregens.heroes.find(h => h.name === name))
const NAMES: Record<string, string> = { [ANA_CHARACTER]: 'Bram Ashguard', [BEN_CHARACTER]: 'Tally Brasswick' }
const MOST = Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [id, maximaOf(sheetOf(name))]))
const KEY = `${GM}/${G1}`

function seeded(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

function table(seed = 1) {
  const w = world()
  w.deps.live!.rng = seeded(seed)
  for (const [owner, id] of [[ANA, ANA_CHARACTER], [BEN, BEN_CHARACTER]] as const) {
    w.characters.set(`${owner}/${id}`, { ...sheetOf(NAMES[id]!), id, ownerId: owner, createdAt: 'x', updatedAt: 'x' })
  }
  const foe = (id: string, at: number) => ({ id, kind: 'entity', type: 'foe', at: [at, 1], ref: { foe: 'grubbin' } })
  const map = {
    id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', width: 12, height: 12, createdAt: 'x', updatedAt: 'x',
    objects: [{ id: 'ground', kind: 'space', type: 'earth', at: [0, 144] }, { id: 's', kind: 'portal', type: 'start', at: [50, 1] }, foe('one', 51), foe('two', 100)],
  }
  w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
  const view = async (who = GM) => (await w.call('GET', `/games/${G1}/live`, who)).body
  const post = async (change: object, who = GM) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view(GM)).rev, ...change })
  const send = async (change: object, who = GM) => {
    const r = await post(change, who)
    expect(r.status, `${JSON.stringify(change)}: ${r.text}`).toBe(200)
    return r.body
  }
  const fight = (change: object, who = GM) => send({ fight: change }, who)
  const undo = async () => send({ undo: { n: (await view()).undo.n } })
  const state = () => structuredClone(w.states.get(KEY)!)
  /** The next thing anyone can do, done. */
  const step = async () => {
    for (const who of [GM, ANA, BEN]) {
      const move = nextMove((await view(who)).fight) as { do: string } | undefined
      if (move) { await fight(move, who); return move }
    }
    throw new Error('Nobody can do anything')
  }
  const until = async (done: (v: any) => boolean, most = 300) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    for (let i = 0; i < most; i++) {
      const v = await view()
      if (done(v)) return v
      await step()
    }
    throw new Error('It never came to that')
  }
  return { w, view, post, send, fight, undo, state, step, until }
}
const START = { do: 'start', foes: [{ id: 'pocketwarden', count: 1 }], setup: {} }
const GRUBS = { do: 'start', foes: [{ id: 'grubbin', count: 1 }], setup: {} }

/** Everything an undo puts back: all but the log's lines, the change's own number and what the table was told. */
function played({ rev: _rev, undo: _undo, lastChange: _last, updatedAt: _at, throws: _throws, stage, fight, ...rest }: LiveState) {
  const { logStart: _start, state, ...f } = fight ?? { logStart: 0, state: undefined }
  const { log: _log, ...s } = state ?? { log: [] }
  // A list longer than its sheet allows is cut to length whenever the table is read, before anything is done to it.
  const characters = Object.fromEntries(Object.entries(rest.characters).map(([id, c]) => [id, {
    ...c, values: Object.fromEntries(Object.entries(c.values).map(([k, v]) => [k, Array.isArray(v) ? v.slice(0, MOST[id]![k] ?? v.length) : v])),
  }]))
  return JSON.parse(JSON.stringify({ ...rest, characters, stage: { ...stage, found: undefined }, fight: fight && { ...f, state: s } }))
}

describe('undoing a fight, action by action', () => {
  it('goes back to exactly how the table was from any point of a whole boss fight, and stays small', async () => {
    const t = table(3)
    await t.fight(START)
    // Sized for one and no longer Tough (VTTER-371), so the fight is over sooner. It still has a phase to change.
    for (const action of ['size-down', 'size-down', 'size-down', 'use-counter']) await t.fight({ do: 'act', entity: 'pocketwarden', action })
    let before = t.state()
    /** The table before the action that now waits on someone. */
    let base: LiveState | undefined
    let biggest = 0
    let over = false
    for (let i = 0; i < 400 && !over; i++) {
      const move = await t.step()
      const after = t.state()
      if (before.fight!.pending) { if (!after.fight?.pending) { before = base!; base = undefined } else before = base! } else if (after.fight?.pending) base = before
      expect(after.undo!.length).toBeLessThanOrEqual(KEPT_UNDO)
      expect(itemBytes(after.undo)).toBeLessThanOrEqual(UNDO_BYTES)
      biggest = Math.max(biggest, itemBytes(after))
      if (i % 4 === 0) {
        await t.undo()
        expect(played(t.state()), `after ${JSON.stringify(move)}`).toEqual(played(before))
        t.w.states.set(KEY, structuredClone(after))
      }
      before = after
      // The last blow closes it by itself (VTTER-360), and is undone with it.
      over = !after.fight
    }
    expect(over).toBe(true)
    expect(biggest).toBeLessThan(ITEM_BYTES)

    // Then all the way back, as far as it goes.
    const kept = t.state().undo!.length
    expect(kept).toBeGreaterThan(5)
    for (let i = 0; i < kept; i++) await t.undo()
    expect((await t.view()).undo).toBeNull()
    expect((await t.post({ undo: { n: 1 } })).status).toBe(409)
  }, 120_000)

  it('brings back a defeated foe, the turn and every chip, and the fight that ended with it', async () => {
    const t = table(5)
    for (const id of [ANA_CHARACTER, BEN_CHARACTER]) await t.send({ character: { id, set: { chips: { ...pile(2, 1), mythic: 0 } } } })
    await t.fight(GRUBS)
    // One more hit and it is out.
    await t.fight({ do: 'correct', entity: 'grubbin', property: 'grit', value: 1 })
    let last = t.state()
    for (let i = 0; i < 300 && t.state().fight; i++) {
      if (!t.state().fight!.pending) last = t.state()
      await t.step()
    }
    const over = await t.view()
    // It closed with the blow that ended it (VTTER-360).
    expect(over.fight).toBeNull()
    expect(over.ended.text).toBe('The characters win')
    expect(over.undo.label).toMatch(/Attack.*→ Grubbin/)
    const alive = await t.undo()
    expect(alive.fight.over).toBeNull()
    expect(alive).not.toHaveProperty('ended')
    // Rolls the table has seen aren't thrown again.
    expect(alive.fight.rolls).toEqual([])
    expect(alive.fight.entities.find((e: { name: string }) => e.name === 'Grubbin').inPlay).toBe(true)
    expect(alive.fight.active).toBe(last.fight!.state.turn.active)
    expect(played(t.state())).toEqual(played(last))
    // And on it goes.
    await t.until(v => v.fight === null)
  }, 60_000)

  it('gives everyone their chips back from a crew all in, and drops one nobody has agreed to (VTTER-374)', async () => {
    const t = table()
    for (const id of [ANA_CHARACTER, BEN_CHARACTER]) await t.send({ character: { id, set: { chips: { ...pile(3, 0), mythic: 0 } } } })
    await t.fight(START)
    await t.until(v => [ANA_CHARACTER, BEN_CHARACTER].includes(v.fight.active) && !v.fight.waiting)
    const before = t.state()
    const own = before.fight!.state.turn.active!
    const [who, other] = own === ANA_CHARACTER ? [ANA, BEN] : [BEN, ANA]
    const crew = { do: 'act', entity: own, action: 'crew-all-in', target: 'pocketwarden' }
    for (const id of [ANA_CHARACTER, BEN_CHARACTER]) await t.send({ character: { id, set: { chips: { ...pile(3, 0), mythic: 0 } } } })
    const ready = t.state()
    await t.fight(crew, who)
    await t.fight({ do: 'agree', yes: false }, other)
    expect(played(t.state())).toEqual(played(ready))
    expect(t.state().undo).toEqual(ready.undo)
    await t.fight(crew, who)
    await t.fight({ do: 'agree', yes: true }, other)
    expect(played(t.state()).characters).not.toEqual(played(ready).characters)
    await t.undo()
    expect(played(t.state())).toEqual(played(ready))
  })

  it('takes back a whole action with its answer, and one that still waits', async () => {
    const t = table()
    await t.fight(START)
    await t.until(v => v.fight.waiting !== null)
    const waiting = t.state()
    expect(waiting.undo!.at(-1)!.open).toBe(true)
    const label = (await t.view()).undo.label
    // While it waits.
    await t.undo()
    const before = t.state()
    expect(before.fight!.pending).toBeUndefined()
    // Answered, with a value put right in between: all of it goes back together, never to halfway.
    t.w.states.set(KEY, structuredClone(waiting))
    await t.send({ character: { id: ANA_CHARACTER, set: { grit: 3 } } })
    for (let i = 0; i < 10 && t.state().fight!.pending; i++) await t.step()
    expect((await t.view()).undo.label).toBe(label)
    await t.undo()
    expect(played(t.state())).toEqual(played(before))
    // Cancelled, it is no longer there to undo.
    t.w.states.set(KEY, structuredClone(waiting))
    await t.fight({ do: 'cancel' })
    expect(t.state().undo).toEqual(before.undo)
  })

  it('never gives a roll a number the table has already seen', async () => {
    const t = table()
    await t.fight(START)
    // The foes roll for their hands as it starts.
    const first = (await t.view()).fight.rolls.length
    const rolled = await t.until(v => v.fight.rolls.length > first && !v.fight.waiting)
    const seen = Math.max(...rolled.fight.rolls.map((r: { n: number }) => r.n))
    const lastLine = rolled.fight.log.at(-1).n
    const back = await t.undo()
    expect(back.fight.log.at(-1).n).toBeGreaterThanOrEqual(lastLine)
    expect(back.fight.rolls.map((r: { n: number }) => r.n)).not.toContain(seen)
    expect(back.fight.cards.flatMap((c: { rolls: number[] }) => c.rolls)).not.toContain(seen)
    const again = await t.until(v => v.fight.rolls.length > back.fight.rolls.length)
    expect(again.fight.rolls.at(-1).n).toBeGreaterThan(lastLine)
  })
})

describe('what else changes in a fight', () => {
  const mapped = async () => {
    const t = table()
    await t.send({ stage: { sceneId: null, mapId: MAP } })
    await t.fight({ ...GRUBS, foes: [], tokens: ['e:one'] })
    return t
  }

  it('puts back a token that moved, one that was shown, and the mark on one that fell', async () => {
    const t = await mapped()
    const start = t.state()
    await t.send({ show: { pieces: ['e:one'], shown: true } })
    await t.send({ move: { piece: 'e:one', to: 70 } })
    const moved = t.state()
    const out = await t.fight({ do: 'correct', entity: 'grubbin', property: 'grit', value: 0 })
    expect(out.pieces.find((p: { id: string }) => p.id === 'e:one').flags).not.toEqual([])
    await t.undo()
    expect(played(t.state())).toEqual(played(moved))
    const label = (await t.view()).undo.label
    expect(label).toMatch(/Grubbin.* moved/)
    const back = await t.undo()
    expect(back.pieces.find((p: { id: string }) => p.id === 'e:one').at).toBe(51)
    await t.undo()
    expect(played(t.state())).toEqual(played(start))
    expect((await t.view(ANA)).pieces.some((p: { id: string }) => p.id === 'e:one')).toBe(false)
  })

  it('leaves free dice alone, and a change of map or a new session leaves nothing to undo', async () => {
    const t = await mapped()
    await t.send({ dice: { throw: { d6: 1 } } })
    expect((await t.view()).undo.label).toBe('The fight starts')
    await t.undo()
    expect(t.state().throws).toHaveLength(1)
    expect((await t.view()).fight).toBeNull()

    await t.fight(GRUBS)
    await t.send({ stage: { sceneId: null, mapId: null } })
    expect((await t.view()).undo).toBeNull()

    await t.step()
    expect((await t.view()).undo).not.toBeNull()
    const go = async (what: string) => t.w.call('POST', `/games/${G1}/live/${what}`, GM, { rev: (await t.view()).rev })
    await go('pause')
    expect((await t.view()).undo).toBeUndefined()
    expect((await t.post({ undo: { n: t.state().undo!.at(-1)!.n } })).status).toBe(400)
    await go('resume')
    expect((await t.view()).undo).toBeNull()
  })

  it('takes back a check with the dice that rolled as it was called, but never how a player rolls (VTTER-347)', async () => {
    const t = table()
    t.w.deps.presence.presenceOf = async ids => Object.fromEntries(ids.map(id => [id, { gameId: G1, seenAt: Date.now() }]))
    await t.fight(GRUBS)
    const start = t.state()
    await t.send({ rolling: { auto: true } }, ANA)
    // It is hers alone, so it is nothing for the GM to undo.
    expect((await t.view()).undo.label).toBe('The fight starts')
    const out = await t.send({ check: { do: 'call', call: { attribute: 'Might', skill: '', dc: 12, characterIds: [ANA_CHARACTER, BEN_CHARACTER] } } })
    expect(out.calls.called[0].seats.map((s: { result?: object }) => !!s.result)).toEqual([true, false])
    const back = await t.undo()
    expect(back.calls.called).toEqual([])
    const { autoRoll, ...rest } = t.state()
    expect(autoRoll).toEqual([ANA])
    expect(played(rest)).toEqual(played(start))
  })

  it('keeps nothing outside a fight, and forgets the last one once the table moves on', async () => {
    const t = table()
    await t.send({ character: { id: ANA_CHARACTER, set: { grit: 5 } } })
    expect(t.state().undo).toBeUndefined()
    expect(await t.view()).not.toHaveProperty('undo')
    await t.fight(GRUBS)
    await t.fight({ do: 'end' })
    expect((await t.view()).undo.label).toBe('The fight ends')
    await t.send({ character: { id: ANA_CHARACTER, set: { grit: 4 } } })
    expect(await t.view()).not.toHaveProperty('undo')
  })
})

describe('who may undo, and what they are told', () => {
  it('is the GM\'s alone; a solo player owns their Game, so it is theirs', async () => {
    const t = table()
    await t.fight(START)
    const { undo: { n } } = await t.view()
    for (const [who, status] of [[ANA, 403], [BEN, 403], [EVE, 404]] as const) expect((await t.post({ undo: { n } }, who)).status).toBe(status)
    for (const bad of [{}, { n: -1 }, { n: '1' }, null]) expect((await t.post({ undo: bad })).status).toBe(400)
    t.w.games.get(G1)!.solo = true
    await t.undo()
    expect(t.w.logLines().at(-1)).toBe('Undone: The fight starts')
  })

  it('refuses one the button no longer names, and sends the new last action', async () => {
    const t = table()
    await t.fight(START)
    const read = await t.view()
    await t.step()
    const acted = t.state()
    // From the number the page had, and from the newest with the old action.
    for (const rev of [read.rev, acted.rev]) {
      const r = await t.w.call('POST', `/games/${G1}/live`, GM, { rev, undo: { n: read.undo.n } })
      expect(r.status).toBe(409)
      expect(r.body.live.undo).toEqual({ n: acted.rev, label: acted.undo!.at(-1)!.label })
    }
    expect(t.state()).toEqual(acted)
  })

  it('tells the table that the GM undid it and nudges everyone, and the log keeps the first line', async () => {
    const t = table()
    await t.fight(START)
    const lines = t.w.logLines().length
    const nudges = t.w.nudges.length
    const back = await t.undo()
    expect(t.w.logLines().slice(lines)).toEqual(['The GM undid: The fight starts'])
    expect(t.w.logLines()[0]).toMatch(/^A fight starts/)
    expect(t.w.nudges.slice(nudges)).toContainEqual({ gameId: G1, memberIds: [GM, ANA, BEN], message: { type: 'changed', rev: back.rev } })
    expect((await t.view(ANA)).lastChange.what).toBe('The GM undid: The fight starts')
  })

  it('never sends a player what is kept, nor what only the GM knew', async () => {
    const t = table()
    await t.fight({ ...START, foes: [{ id: 'pocketwarden', count: 1 }, { id: 'grubbin', count: 2 }] })
    const log = async (who: string) => (await t.w.call('GET', `/games/${G1}/log`, who)).text
    for (let i = 0; i < 30; i++) {
      const state = t.state()
      for (const who of [ANA, BEN]) {
        const { status, body } = await t.w.call('GET', `/games/${G1}/live`, who)
        expect(status).toBe(200)
        expect(body).not.toHaveProperty('undo')
        // Nor in the GM's own look at the players' side.
        if (who === ANA) expect((await t.w.call('GET', `/games/${G1}/live?as=player`, GM)).body).not.toHaveProperty('undo')
        // Whatever is up a foe's sleeve stays face down, before and after an undo.
        for (const h of body.fight.hands) if (h.side !== body.fight.sides[0]) expect(h.sleeved.every((c: string | null) => c === null)).toBe(true)
      }
      expect(Object.keys((await t.view()).undo ?? { n: 0, label: '' }).sort()).toEqual(['label', 'n'])
      if (i % 7 === 6 && state.undo) {
        const r = await t.w.call('POST', `/games/${G1}/live`, GM, { rev: state.rev, undo: { n: state.undo.at(-1)!.n } })
        expect(r.status).toBe(200)
        expect(r.text).not.toMatch(/"steps"|sub-/)
      }
      if (!t.state().fight) break
      await t.step()
    }
    await t.until(v => !v.fight.waiting)
    // A foe's value put right: the players hear only that something was undone.
    await t.fight({ do: 'correct', entity: 'pocketwarden', property: 'grit', value: 7 })
    expect((await t.view()).undo.label).toMatch(/Grit set to 7/)
    await t.undo()
    expect((await t.view(ANA)).lastChange.what).toBe('The GM undid the last action')
    expect(await log(ANA)).not.toMatch(/set to 7/)
    expect(await log(GM)).toMatch(/Undone: .*set to 7/)
  }, 60_000)

  it('says nothing to the table of what only the GM could see', async () => {
    const t = table()
    await t.send({ stage: { sceneId: null, mapId: MAP } })
    await t.fight({ ...GRUBS, foes: [], tokens: ['e:one'] })
    const { lastChange } = await t.view(ANA)
    const lines = await t.w.call('GET', `/games/${G1}/log`, ANA)
    await t.send({ pieces: { do: 'remove', piece: 'e:two' } })
    await t.undo()
    expect((await t.view(ANA)).lastChange).toEqual(lastChange)
    expect((await t.w.call('GET', `/games/${G1}/log`, ANA)).body).toEqual(lines.body)
  })
})

describe('how it is kept', () => {
  const back = (was: Record<string, unknown>, now: Record<string, unknown>) => {
    const root = structuredClone(now)
    takeSteps(root, stepsBack(was, now))
    return root
  }

  it('turns anything back into what it was, whatever it holds', () => {
    const cases: [Record<string, unknown>, Record<string, unknown>][] = [
      [{ a: 1 }, { a: 2 }], [{ a: 1 }, {}], [{}, { a: { b: [] } }], [{ a: null }, { a: 0 }], [{ a: { b: 1, c: [1, 2] } }, { a: { b: 1, c: [2] } }],
      [{ deck: ['x', 'y', 'z'] }, { deck: ['y', 'z'] }], [{ deck: [] }, { deck: ['x'] }], [{ l: [{ a: 1 }, { a: 2 }] }, { l: [{ a: 1 }, { a: 3 }, { a: 4 }] }],
      [{ l: [1, 1, 1] }, { l: [1, 1] }], [{ a: [1] }, { a: { 0: 1 } }], [{ a: 'x' }, { a: ['x'] }], [{ warp: { coils: { left: 4 } } }, { warp: { coils: {} }, heat: 9 }],
    ]
    for (const [was, now] of cases) {
      expect(back(was, now)).toEqual(was)
      expect(back(now, was)).toEqual(now)
    }
    expect(stepsBack({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toEqual([])
  })

  it('works for a made-up game\'s fight, and never grows past its limits', () => {
    const at = (n: number, size = 1): LiveState => ({
      rev: n, runId: 'r', table: { static: n }, stage: { sceneId: null, mapId: null, rev: 0 }, characters: {}, lastChange: null, updatedAt: '',
      fight: { rows: {}, names: {}, owners: {}, logStart: 0, state: { entities: [{ id: 'frame', values: { hum: 'h'.repeat(size) + n } }], game: { static: n }, log: [] } } as never,
    })
    let state = at(0)
    for (let n = 1; n <= KEPT_UNDO + 5; n++) state = keepUndo(state, { ...at(n), undo: state.undo }, { n, label: `Change ${n}` })
    expect(state.undo).toHaveLength(KEPT_UNDO)
    const { state: was, entry } = undoLast(state, 99)
    expect(entry.label).toBe(`Change ${KEPT_UNDO + 5}`)
    expect(was.table).toEqual({ static: KEPT_UNDO + 4 })
    expect(was.fight!.state.game).toEqual({ static: KEPT_UNDO + 4 })

    // Big changes: fewer are kept, and none when even one is too many.
    state = at(0, 30_000)
    for (let n = 1; n <= 10; n++) state = keepUndo(state, { ...at(n, 30_000), undo: state.undo }, { n, label: 'x' })
    expect(state.undo).toHaveLength(3)
    expect(keepUndo(at(0, 200_000), at(1, 200_000), { n: 1, label: 'x' }).undo).toBeUndefined()
  })

})
