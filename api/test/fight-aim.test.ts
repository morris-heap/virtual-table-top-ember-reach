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
async function table(at = [NEXT, FAR], sheet: object = {}) {
  const w = world()
  const ana = `${ANA}/${ANA_CHARACTER}`
  w.characters.set(ana, { ...w.characters.get(ana)!, ...sheet })
  const foe = (id: string, hex: number) => ({ id, kind: 'entity', type: 'foe', at: [hex, 1], ref: { foe: 'grubbin' } })
  const map = {
    id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', ...grid, createdAt: 'x', updatedAt: 'x',
    objects: [{ id: 'floor', kind: 'space', type: 'rock-floor', at: [0, grid.width * grid.height] }, { id: 's', kind: 'portal', type: 'start', at: [98, 1] }, foe('one', at[0]!), foe('two', at[1]!)],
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
  const turnOf = (entity: string) => until(f => f.active === entity, entity)
  /** Cards are drawn and played until the fight is as asked. */
  const until = async (done: (fight: { active: string | null; round: number }) => boolean, entity = '') => {
    for (let n = 0; n < 60; n++) {
      const { fight } = (await view(GM)).body
      if (done(fight)) return
      const { can } = fight
      const next = can.draw.length ? { do: 'draw', hand: can.draw[0] }
        : can.begin.length ? { do: 'begin', entity: can.begin.includes(entity) ? entity : can.begin[0] }
          : fight.active ? { do: 'endTurn' } : can.finish ? { do: 'finish' }
            : can.play.length ? { do: 'play', hand: can.play[0].hand, card: can.play[0].card } : { do: 'endRound' }
      await send(GM, { fight: next })
    }
    throw new Error(`It never came to that${entity && `: a turn for ${entity}`}`)
  }
  const act = (who: string, fight: object) => post(who, { fight: { do: 'act', ...fight } })
  const state = () => w.states.get(`${GM}/${G1}`)!
  return { view, post, send, act, turnOf, until, state }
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

describe('a player moving their token in a fight (VTTER-307)', () => {
  const piece = `c:${ANA_CHARACTER}`
  const move = (to: number) => ({ move: { piece, to } })
  const mine = (r: { body: { pieces: { id: string; at: number; canMove: boolean }[] } }) => r.body.pieces.find(p => p.id === piece)!
  const spends = (r: { body: { fight: { turn: { spends: { id: string; left: number }[] } | null } } }) => Object.fromEntries((r.body.fight.turn?.spends ?? []).map(s => [s.id, s.left]))

  it('uses their Move and saves both at once, and the next attack is measured from there', async () => {
    const t = await table()
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.turnOf(ANA_CHARACTER)
    expect(mine(await t.view(ANA)).canMove).toBe(true)
    const before = spends(await t.view(ANA))
    const to = HERE + 1 - grid.width
    const moved = await t.send(ANA, move(to))
    expect(mine(moved)).toMatchObject({ at: to, canMove: false })
    expect(spends(moved)).toEqual({ ...before, moves: before.moves! - 1 })
    expect(attackOf(moved).far).not.toContainEqual(expect.objectContaining({ id: 'grubbin-1' }))
    // Everyone sees where it is, and only whoever may act what is left.
    expect(mine(await t.view(BEN)).at).toBe(to)
    expect((await t.view(BEN)).body.fight.turn).toBeNull()

    const again = await t.post(ANA, move(HERE))
    expect(again.status).toBe(400)
    expect(again.body.error).toBe('You have no Move left this turn')
    expect(mine(await t.view(ANA)).at).toBe(to)
    // The GM moves it for them, and nobody pays.
    await t.send(GM, move(HERE))
    expect(spends(await t.view(ANA))).toEqual({ ...before, moves: before.moves! - 1 })
    await t.send(ANA, { fight: { do: 'act', entity: ANA_CHARACTER, action: 'dash' } })
    await t.send(ANA, move(to))
  })

  it('costs nothing when the map refuses it, and is refused on another\'s turn', async () => {
    const t = await table()
    await t.turnOf(ANA_CHARACTER)
    const before = spends(await t.view(ANA))
    // A hidden foe's hex reads like any other blocked way.
    for (const to of [NEXT, HERE - 6 * grid.width]) {
      const no = await t.post(ANA, move(to))
      expect(no.status).toBe(400)
      expect(no.body.error).toMatch(/farther than one Move/)
    }
    expect(spends(await t.view(ANA))).toEqual(before)
    await t.turnOf('grubbin-1')
    expect(mine(await t.view(ANA)).canMove).toBe(false)
    const early = await t.post(ANA, move(HERE + 1))
    expect([early.status, early.body.error]).toEqual([400, 'You can move on your turn'])
    expect(mine(await t.view(ANA)).at).toBe(HERE)
    expect(mine(await t.view(GM)).canMove).toBe(true)
  })

  it('costs nothing outside a fight', async () => {
    const t = await table()
    await t.send(GM, { fight: { do: 'end' } })
    await t.send(ANA, move(HERE + 1))
    await t.send(ANA, move(HERE))
  })
})

describe('the GM moving a token in a fight (VTTER-354)', () => {
  type Turned = { body: { fight: { turn: { entity: string; spends: { id: string; left: number }[] } | null } }; text: string }
  const moves = (r: Turned) => r.body.fight.turn?.spends.find(s => s.id === 'moves')?.left

  it('uses a foe\'s Move on its turn, is never refused for it, and tells no player', async () => {
    const t = await table()
    await t.send(GM, { show: { pieces: ['e:one'], shown: true } })
    await t.turnOf('grubbin-1')
    expect((await t.view(GM)).body.fight.turn.spends.map((s: { id: string; left: number }) => [s.id, s.left])).toEqual([['actions', 1], ['fast', 1], ['moves', 1]])
    // Moving the other one spends nothing.
    await t.send(GM, { move: { piece: 'e:two', to: FAR + 1 } })
    expect(moves(await t.view(GM))).toBe(1)
    const log = (await t.view(ANA)).body.fight.log
    expect(moves(await t.send(GM, { move: { piece: 'e:one', to: NEXT + 1 } }))).toBe(0)
    await t.send(GM, { move: { piece: 'e:one', to: NEXT } })
    for (const who of [ANA, BEN]) {
      const seen = await t.view(who)
      expect(seen.body.fight.turn).toBeNull()
      expect(seen.body.fight.can).not.toHaveProperty('blocked')
      expect(seen.body.fight.log).toEqual(log)
    }
  })

  it('leaves the Move as it was when the hex is taken, and gives it back when undone', async () => {
    const t = await table()
    await t.turnOf('grubbin-1')
    expect((await t.post(GM, { move: { piece: 'e:one', to: HERE } })).status).toBe(400)
    expect(moves(await t.view(GM))).toBe(1)
    await t.send(GM, { move: { piece: 'e:one', to: NEXT + 1 } })
    const { undo } = (await t.view(GM)).body
    await t.send(GM, { undo: { n: undo.n } })
    expect(moves(await t.view(GM))).toBe(1)
  })
})

describe('what a turn can\'t do now (VTTER-354)', () => {
  it('is told to whoever takes it alone, and reads the same whether a foe is hidden or hurt', async () => {
    const told = async (change?: (t: Awaited<ReturnType<typeof table>>) => Promise<unknown>) => {
      const t = await table()
      await change?.(t)
      await t.turnOf(ANA_CHARACTER)
      expect((await t.view(BEN)).body.fight.can).not.toHaveProperty('blocked')
      const { fight } = (await t.view(ANA)).body
      return fight.can.blocked as { action: string; why: string }[]
    }
    const hidden = await told()
    expect(hidden.map(b => b.why)).toContain('You aren\'t Prone')
    expect(await told(t => t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } }))).toEqual(hidden)
    expect(await told(t => t.send(GM, { fight: { do: 'condition', entity: 'grubbin-1', condition: 'prone', on: true } }))).toEqual(hidden)
    expect(JSON.stringify(hidden)).not.toMatch(/grubbin|e:one|defense|grit \d/i)
  })
})

describe('skipping what is left of a turn (VTTER-310)', () => {
  it('is for its player and the GM, and the last of it ends the turn for everyone', async () => {
    const t = await table()
    await t.turnOf(ANA_CHARACTER)
    const skip = (property: unknown) => ({ fight: { do: 'skip', property } })
    expect((await t.post(BEN, skip('fast'))).status).toBe(403)
    expect((await t.post(ANA, skip('grit'))).status).toBe(400)
    expect((await t.post(ANA, skip({ a: 1 }))).status).toBe(400)
    await t.send(ANA, skip('fast'))
    expect((await t.post(ANA, skip('fast'))).status).toBe(400)
    await t.send(GM, skip('moves'))
    await t.send(ANA, skip('actions'))
    for (const who of [ANA, BEN, GM]) expect((await t.view(who)).body.fight).toMatchObject({ active: null, playing: [], turn: null })
  })
})

describe('the hex in a request', () => {
  const act = (hex: unknown) => parseFightBody({ do: 'act', entity: 'a', action: 'b', hex })
  it('is a whole number and nothing else', () => {
    expect(act(5)).toEqual({ do: 'act', entity: 'a', action: 'b', hex: 5 })
    for (const bad of [-1, 1.5, '5', null, {}, 1e9]) expect(() => act(bad)).toThrow(/fight.hex/)
  })
})

describe('a Spark’s Tricks at the table (VTTER-359)', () => {
  const piece = `c:${ANA_CHARACTER}`
  const speed = (r: { body: { pieces: { id: string; speed: number }[] } }) => r.body.pieces.find(p => p.id === piece)!.speed
  type Seen = { body: { fight: { entities: { id: string; values: { label: string; text: string }[] }[] } } }
  const looks = (r: Seen) => Object.fromEntries(r.body.fight.entities.filter(e => e.id.startsWith('grubbin')).map(e => [e.id, e.values.map(v => v.label)]))
  const trick = (action: string) => ({ entity: ANA_CHARACTER, action })

  it('tells how hurt a foe is to whoever read the room alone, in a word, and never of a hidden token', async () => {
    const t = await table([NEXT, FAR], { spark: 'Overdrive', sparkStage: 'kindled' })
    await t.send(GM, { show: { pieces: ['e:one'], shown: true } })
    await t.turnOf(ANA_CHARACTER)
    const nothing = { 'grubbin-1': [], 'grubbin-2': [] }
    expect(looks(await t.view(ANA))).toEqual(nothing)
    const read = await t.act(ANA, trick('read-the-room'))
    expect(read.status, read.text).toBe(200)
    for (const r of [read, await t.view(ANA)]) {
      expect(looks(r)).toEqual({ 'grubbin-1': ['Looks'], 'grubbin-2': [] })
      expect(r.body.fight.entities.find((e: { id: string }) => e.id === 'grubbin-1').values).toEqual([{ label: 'Looks', text: 'Unhurt' }])
      // Neither the hidden token nor a foe's numbers come with it.
      expect(r.text).not.toContain('e:two')
    }
    expect(looks(await t.view(BEN))).toEqual(nothing)
    expect(looks(await t.view(GM))['grubbin-2']).not.toContain('Looks')
    // It ends with the turn, and so does what it told.
    await t.turnOf('grubbin-1')
    expect(looks(await t.view(ANA))).toEqual(nothing)
  })

  it('lets a character go a zone farther with Redline, and no farther than that', async () => {
    const t = await table([NEXT, FAR], { spark: 'Overdrive', sparkStage: 'kindled' })
    await t.turnOf(ANA_CHARACTER)
    const before = speed(await t.view(ANA))
    const away = (n: number) => HERE + n
    expect((await t.post(ANA, { move: { piece, to: away(before + 1) } })).status).toBe(400)
    const fast = await t.act(ANA, trick('redline'))
    expect(fast.status, fast.text).toBe(200)
    expect(speed(fast)).toBe(before + 1)
    expect((await t.post(ANA, { move: { piece, to: away(before + 2) } })).status).toBe(400)
    await t.send(ANA, { move: { piece, to: away(before + 1) } })
  })
})

describe('a Spark’s Techniques at the table (VTTER-359)', () => {
  const me = `c:${ANA_CHARACTER}`
  const burning = (spark: string) => ({ spark, sparkStage: 'burning' })
  type Pieces = { body: { pieces: { id: string; at: number }[] }; text: string }
  const where = (r: Pieces, id: string) => r.body.pieces.find(p => p.id === id)?.at
  const waiting = async (t: Awaited<ReturnType<typeof table>>, who: string) => (await t.view(who)).body.fight.waiting
  const ready = async (spark: string, at?: number[]) => {
    const t = await table(at, burning(spark))
    await t.send(GM, { character: { id: ANA_CHARACTER, set: { ember: 3 } } })
    return t
  }

  it('moves a token where its player picks, for everyone, and one undo takes back the whole of it', async () => {
    const t = await ready('Foulwind')
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.turnOf(ANA_CHARACTER)
    await t.send(ANA, { fight: { do: 'act', entity: ANA_CHARACTER, action: 'blast' } })
    const asked = await waiting(t, ANA)
    expect(asked).toMatchObject({ kind: 'place', who: ANA_CHARACTER })
    // Two zones over anyone in the way, and never onto them.
    const over = NEXT - grid.width
    expect([asked.hexes.includes(over), asked.hexes.includes(NEXT), asked.hexes.includes(HERE)]).toEqual([true, false, false])
    expect(asked.hexes.every((h: number) => distance(grid, HERE, h) <= 2)).toBe(true)
    // Nobody else is told where that could be, or picks it.
    expect(await waiting(t, BEN)).toMatchObject({ kind: 'other' })
    expect((await t.view(BEN)).text).not.toMatch(/"hexes"/)
    expect((await t.post(BEN, { fight: { do: 'answer', value: over } })).status).toBe(403)
    const no = await t.post(ANA, { fight: { do: 'answer', value: HERE - 3 * grid.width } })
    expect([no.status, no.body.error]).toEqual([400, 'They can\'t be moved there: it is too far, or the way is blocked'])
    const moved = await t.send(ANA, { fight: { do: 'answer', value: over } })
    expect(where(moved, me)).toBe(over)
    for (const who of [BEN, GM]) expect(where(await t.view(who), me)).toBe(over)
    const { undo } = (await t.view(GM)).body
    await t.send(GM, { undo: { n: undo.n } })
    expect(where(await t.view(ANA), me)).toBe(HERE)
    expect(await waiting(t, ANA)).toBeNull()
  })

  it('says and shows nothing of a hidden token in the way, and refuses its hex like any other blocked one', async () => {
    const t = await ready('Foulwind')
    await t.turnOf(ANA_CHARACTER)
    const r = await t.act(ANA, { entity: ANA_CHARACTER, action: 'blast' })
    expect(r.status, r.text).toBe(200)
    expect(r.body.fight.waiting.hexes).toContain(NEXT)
    expect(r.text).not.toMatch(/e:one|e:two/)
    const no = await t.post(ANA, { fight: { do: 'answer', value: NEXT } })
    expect(no.body.error).toBe('They can\'t be moved there: it is too far, or the way is blocked')
    await t.send(ANA, { fight: { do: 'answer', value: 'stay' } })
    expect(where(await t.view(ANA), me)).toBe(HERE)
  })

  it('lets a player answer an attack before the dodge, on an ally or themselves, and tells the rest nothing', async () => {
    const t = await ready('Null')
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.send(GM, { move: { piece: `c:${BEN_CHARACTER}`, to: HERE + 1 } })
    await t.turnOf('grubbin-1')
    await t.send(GM, { move: { piece: 'e:one', to: HERE + 1 - grid.width } })
    const hit = await t.act(GM, { entity: 'grubbin-1', action: 'foe-attack', target: BEN_CHARACTER })
    expect(hit.status, hit.text).toBe(200)
    const can = async (who: string) => (await t.view(who)).body.fight.can.actions.map((a: Offered) => [a.action, a.targets])
    expect(await can(ANA)).toEqual([['swallow', [BEN_CHARACTER]]])
    expect(await can(BEN)).toEqual([])
    const swallow = { entity: ANA_CHARACTER, action: 'swallow', target: BEN_CHARACTER }
    expect((await t.act(BEN, swallow)).status).toBe(403)
    const used = await t.act(ANA, swallow)
    expect(used.status, used.text).toBe(200)
    // It costs warmth or voice, then the attack waits for its target again.
    if (used.body.fight.waiting?.kind === 'question') await t.send(ANA, { fight: { do: 'answer', value: used.body.fight.waiting.options[0] } })
    expect(await waiting(t, BEN)).toMatchObject({ kind: 'roll' })
    expect(await can(ANA)).toEqual([])
    await t.send(BEN, { fight: { do: 'roll' } })
  })

  it('holds the last turn of a round open for an answer to its attack, then lets the round end by itself', async () => {
    const t = await ready('Null')
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.send(GM, { move: { piece: `c:${BEN_CHARACTER}`, to: HERE + 1 } })
    await t.turnOf('grubbin-1')
    await t.send(GM, { move: { piece: 'e:one', to: HERE + 1 - grid.width } })
    // Nobody has a card left.
    for (const h of Object.values(t.state().fight!.state.cards!.hands)) Object.assign(h, { drawn: true, cards: [], sleeved: [] })
    const round = async () => (await t.view(GM)).body.fight.round
    const now = await round()
    expect((await t.act(GM, { entity: 'grubbin-1', action: 'foe-attack', target: BEN_CHARACTER })).status).toBe(200)
    expect(await round()).toBe(now)
    const used = await t.act(ANA, { entity: ANA_CHARACTER, action: 'swallow', target: BEN_CHARACTER })
    expect(used.status, used.text).toBe(200)
    expect(await round()).toBe(now)
    // Whatever is still asked is answered, and the turns left are ended by hand.
    for (let n = 0; n < 20 && await round() === now; n++) {
      const { waiting: w, can, active } = (await t.view(GM)).body.fight
      if (w) {
        const who = (await waiting(t, ANA))?.kind === 'question' ? ANA : BEN
        const asked = await waiting(t, who)
        await t.send(who, { fight: asked.kind === 'question' ? { do: 'answer', value: asked.options[0] } : { do: 'roll' } })
      } else await t.send(GM, { fight: active ? { do: 'endTurn' } : can.begin.length ? { do: 'begin', entity: can.begin[0] } : { do: 'finish' } })
    }
    expect(await round()).toBe(now + 1)
  })

  it('lets one who may pass through foes walk past them, and no other', async () => {
    const walls = async (after?: string) => {
      const t = await ready('Overdrive')
      await t.send(GM, { show: { pieces: ['e:one'], shown: true } })
      await t.turnOf(ANA_CHARACTER)
      if (after) { const r = await t.act(ANA, { entity: ANA_CHARACTER, action: after }); expect(r.status, r.text).toBe(200) }
      return (await t.view(ANA)).body.pieces.find((p: { id: string }) => p.id === me)
    }
    expect(await walls()).not.toHaveProperty('passes')
    expect(await walls('afterimage')).toMatchObject({ passes: true })
  })
})

describe('a Spark’s Ignited Feat at the table (VTTER-359)', () => {
  const ready = async (spark: string, at?: number[]) => {
    const t = await table(at, { spark, sparkStage: 'ignited' })
    await t.send(GM, { character: { id: ANA_CHARACTER, set: { chips: { white: 3, red: 0, blue: 0, mythic: 0 } } } })
    return t
  }
  const use = async (t: Awaited<ReturnType<typeof table>>, action: string, more: object = {}) => {
    const r = await t.act(ANA, { entity: ANA_CHARACTER, action, ...more })
    expect(r.status, r.text).toBe(200)
    return r
  }

  it('True Colors sends no player a hidden token or a foe\'s numbers, whoever used it', async () => {
    const t = await ready('Shrimpfist')
    await t.turnOf(ANA_CHARACTER)
    await use(t, 'true-colors')
    for (const who of [ANA, BEN]) {
      const { text, body } = await t.view(who)
      expect(text).not.toMatch(/e:one|e:two/)
      for (const foe of body.fight.entities.filter((e: { side: string }) => e.side === 'foes')) expect(foe.values, who).toEqual([])
    }
    expect((await t.view(GM)).text).toContain('e:one')
  })

  it('Blur: three turns in a row on one card, with nobody else able to play one', async () => {
    const t = await ready('Overdrive')
    await t.turnOf(ANA_CHARACTER)
    await use(t, 'blur')
    const card = (await t.view(GM)).body.fight.playing.length
    for (let turn = 1; turn <= 3; turn++) {
      await t.send(ANA, { fight: { do: 'endTurn' } })
      const { can, active, playing } = (await t.view(GM)).body.fight
      expect([active, can.begin, can.play, playing.length], `turn ${turn}`).toEqual([null, [ANA_CHARACTER], [], card])
      await t.send(ANA, { fight: { do: 'begin', entity: ANA_CHARACTER } })
      expect((await t.view(GM)).body.fight.active).toBe(ANA_CHARACTER)
    }
    await t.send(ANA, { fight: { do: 'endTurn' } })
    expect((await t.view(GM)).body.fight.can.begin).not.toContain(ANA_CHARACTER)
  })

  it('Cauldron catches every foe within Far that is there, and none beyond it', async () => {
    const t = await ready('Soup', [FAR, HERE - 5 * grid.width])
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.turnOf(ANA_CHARACTER)
    await use(t, 'cauldron', { targets: ['grubbin-1'] })
    expect((await t.view(BEN)).body.fight.aimed).toEqual({ entity: ANA_CHARACTER, targets: ['grubbin-1'] })
  })

  it('Doorway moves its user to a hex they pick within Far, however the way is blocked', async () => {
    const t = await ready('Null')
    await t.send(GM, { show: { pieces: ['e:one', 'e:two'], shown: true } })
    await t.turnOf(ANA_CHARACTER)
    await use(t, 'doorway')
    const { hexes } = (await t.view(ANA)).body.fight.waiting
    const there = FAR + grid.width + 1
    const far = ranges.find(b => b.id === 'far')!.max
    expect([hexes.includes(there), hexes.includes(FAR), hexes.includes(HERE - 5 * grid.width)]).toEqual([true, false, false])
    expect(Math.max(...hexes.map((h: number) => distance(grid, HERE, h)))).toBe(far)
    await t.send(ANA, { fight: { do: 'answer', value: there } })
    expect((await t.view(BEN)).body.pieces.find((p: { id: string }) => p.id === `c:${ANA_CHARACTER}`).at).toBe(there)
  })
})

describe('walls at the table (VTTER-372)', () => {
  const spells = [{ name: 'Reachglass', ember: 2, target: 'x', effect: 'x' }, { name: 'Hearthline', ember: 1, target: 'x', effect: 'x' }]
  const north = (n: number) => HERE - n * grid.width
  const me = `c:${ANA_CHARACTER}`
  /** Ana's turn, with a wall across the hexes one and two north of her. */
  const raised = async (action = 'reachglass', more: object = {}, at?: number[]) => {
    const t = await table(at ?? [HERE - 6 * grid.width, HERE - 6 * grid.width + 3], { spells })
    await t.send(GM, { character: { id: ANA_CHARACTER, set: { ember: 3 } } })
    await t.turnOf(ANA_CHARACTER)
    const r = await t.act(ANA, { entity: ANA_CHARACTER, action, hex: north(1), towards: north(2), ...more })
    expect(r.status, r.text).toBe(200)
    return t
  }
  const walls = async (t: Awaited<ReturnType<typeof table>>, who = BEN) => (await t.view(who)).body.walls

  it('stands for everyone the same, holds back players and not the GM, and says nothing of who raised it but a name', async () => {
    const t = await raised('reachglass', { cells: [0] })
    const seen = await walls(t)
    expect(seen).toEqual([{ id: expect.any(String), label: 'Reachglass', by: expect.any(String), cells: [north(1), north(2), north(3)], does: 'blocks', hostile: false, left: 3 }])
    expect((await t.view(BEN)).text).not.toMatch(new RegExp(ANA))
    for (const who of [ANA, GM]) expect(await walls(t, who)).toEqual(seen)
    const no = await t.post(ANA, { move: { piece: me, to: north(1) } })
    expect([no.status, no.body.error]).toEqual([400, expect.stringMatching(/the way is blocked/)])
    await t.send(GM, { move: { piece: me, to: north(1) } })
    // Whoever is in it may step out.
    const by = `c:${BEN_CHARACTER}`
    await t.send(GM, { move: { piece: by, to: north(2) } })
    await t.turnOf(BEN_CHARACTER)
    await t.send(BEN, { move: { piece: by, to: north(2) + 1 } })
  })

  it('goes once its rounds are up, and an undo brings it back', async () => {
    const t = await raised()
    const { round } = (await t.view(GM)).body.fight
    for (const left of [2, 1]) {
      await t.until(f => f.round === round + 3 - left)
      expect((await walls(t))[0].left).toBe(left)
    }
    await t.until(f => f.round === round + 3)
    expect(await walls(t)).toBeUndefined()
    await t.send(GM, { undo: { n: (await t.view(GM)).body.undo.n } })
    expect((await walls(t))[0].left).toBe(1)
  })

  it('goes with the fight if it stands for rounds, and with the scene if it doesn\'t', async () => {
    const t = await raised()
    await t.send(GM, { fight: { do: 'end' } })
    expect(await walls(t)).toBeUndefined()
    const line = await raised('hearthline')
    expect((await walls(line))[0]).toMatchObject({ does: 'slows', only: 'foes', hostile: false })
    expect((await walls(line))[0]).not.toHaveProperty('left')
    await line.send(GM, { fight: { do: 'end' } })
    expect(await walls(line)).toHaveLength(1)
    // Slow for foes: Ana walks through it as if it wasn't there.
    await line.send(ANA, { move: { piece: me, to: north(2) } })
    const { stage } = (await line.view(GM)).body
    await line.send(GM, { scene: { do: 'open', title: 'Down the well', end: false } })
    await line.send(GM, { stage: { sceneId: (await line.view(GM)).body.stage.sceneId, mapId: stage.mapId } })
    expect(await walls(line)).toHaveLength(1)
    await line.send(GM, { scene: { do: 'end' } })
    expect(await walls(line)).toBeUndefined()
  })

  it('is taken down by the GM alone, once', async () => {
    const t = await raised()
    const [{ id }] = await walls(t)
    expect((await t.post(ANA, { raised: { do: 'remove', id } })).status).toBe(403)
    await t.send(GM, { raised: { do: 'remove', id } })
    expect(await walls(t)).toBeUndefined()
    expect((await t.post(GM, { raised: { do: 'remove', id } })).status).toBe(400)
    for (const bad of [{ do: 'add', id }, { do: 'remove' }, { do: 'remove', id: '../x' }]) expect((await t.post(GM, { raised: bad })).status).toBe(400)
  })

  it('is raised on a hidden foe with no word of it, and none in who it holds back', async () => {
    const t = await raised('reachglass', {}, [north(2), FAR + 3])
    const r = await t.view(ANA)
    expect(r.body.walls[0].cells).toContain(north(2))
    expect(r.text).not.toMatch(/e:one|e:two/)
  })

  it('goes with one undo of the spell, its Ember back', async () => {
    const t = await raised()
    await t.send(GM, { undo: { n: (await t.view(GM)).body.undo.n } })
    expect(await walls(t)).toBeUndefined()
    expect((await t.view(ANA)).body.characters.find((c: { characterId: string }) => c.characterId === ANA_CHARACTER).state.ember).toBe(3)
  })
})
