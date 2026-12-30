// Combat that runs itself at the live table (VTTER-360): rounds and fights that end with nobody asking, the GM ending one whenever
// they like, and each player's own choice of who draws their hand, with what every member is sent of it.
import { describe, expect, it } from 'vitest'
import { ANA, ANA_CHARACTER, BEN, BEN_CHARACTER, EVE, G1, GM, world } from './live-world.ts'
import { nextMove } from './next-move.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
const KEY = `${GM}/${G1}`
const START = { do: 'start', foes: [{ id: 'grubbin', count: 2 }], setup: {} }
const END = { do: 'end' }
/** Two foe hands: a group's, and a Boss's with its own rule for a further turn. */
const BOSS = { do: 'start', foes: [{ id: 'pocketwarden', count: 1 }, { id: 'grubbin', count: 1 }], setup: {} }

function table() {
  const w = world()
  let s = 7
  w.deps.live!.rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  const view = async (who = GM) => (await w.call('GET', `/games/${G1}/live`, who)).body
  const post = async (change: object, who = GM) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view()).rev, ...change })
  const send = async (change: object, who = GM) => {
    const r = await post(change, who)
    expect(r.status, `${JSON.stringify(change)}: ${r.text}`).toBe(200)
    return r.body
  }
  const fight = (change: object, who = GM) => send({ fight: change }, who)
  const state = () => w.states.get(KEY)!
  const cards = () => state().fight!.state.cards!
  const handOf = (id: string) => Object.values(cards().hands).find(h => h.members.includes(id))!
  /** Everyone's hand as the test wants it, all drawn. */
  const deal = (held: Record<string, string[]>) => {
    for (const h of Object.values(cards().hands)) Object.assign(h, { drawn: true, cards: held[h.members[0]!] ?? [], sleeved: [] })
  }
  const step = async () => {
    for (const who of [ANA, BEN, GM]) {
      const now = (await view(who)).fight
      const move = now && nextMove(now)
      if (move) return fight(move as object, who)
    }
    throw new Error('Nobody can do anything')
  }
  const log = async (who: string) => (await w.call('GET', `/games/${G1}/log`, who)).text
  return { w, view, post, send, fight, state, handOf, deal, step, log }
}
const drawn = (v: any) => v.fight.hands.filter((h: any) => h.drawn).flatMap((h: any) => h.members).sort()

describe('a round that ends by itself', () => {
  it('goes with the last card, by whoever spent it, and everyone sees the next one', async () => {
    const t = table()
    await t.fight(START)
    t.deal({ [ANA_CHARACTER]: ['9:spades'] })
    await t.fight({ do: 'play', hand: ANA_CHARACTER, card: '9:spades' }, ANA)
    let v = await t.view(ANA)
    for (const s of v.fight.turn.spends) {
      expect(v.fight.round).toBe(1)
      v = await t.fight({ do: 'skip', property: s.id }, ANA)
    }
    for (const who of [GM, ANA, BEN]) {
      const { fight } = await t.view(who)
      expect(fight.round).toBe(2)
      expect(fight.can.endRound).toBe(false)
    }
    expect(drawn(v)).toEqual(['grubbin-1', 'grubbin-2'])
    // One undo takes back the skip and all it set going.
    const back = await t.send({ undo: { n: (await t.view()).undo.n } })
    expect(back.fight).toMatchObject({ round: 1, active: ANA_CHARACTER })
  })

  it('goes when the last card goes up a sleeve, or its holder is taken out of the fight', async () => {
    const t = table()
    await t.fight(START)
    t.deal({ [ANA_CHARACTER]: ['9:spades'] })
    const held = await t.fight({ do: 'hold', hand: ANA_CHARACTER, card: '9:spades' }, ANA)
    expect(held.fight.round).toBe(2)
    expect((await t.view(BEN)).fight.hands.find((h: any) => h.key === ANA_CHARACTER).sleeved).toEqual([null])

    const other = table()
    await other.fight(BOSS)
    other.deal({ grubbin: ['7:hearts'] })
    expect((await other.fight({ do: 'leave', entity: 'grubbin' })).fight.round).toBe(2)
  })

  it('waits for a Boss who can pay for a further turn, which the GM takes or passes', async () => {
    const t = table()
    await t.fight(BOSS)
    t.deal({ [ANA_CHARACTER]: ['9:spades'] })
    t.state().fight!.state.game.potBlue = 1
    // The fight reads the pot from the table, so it lies there too.
    t.state().table.dread = { white: 0, red: 0, blue: 1 }
    const v = await t.fight({ do: 'hold', hand: ANA_CHARACTER, card: '9:spades' }, ANA)
    expect(v.fight.round).toBe(1)
    const gm = (await t.view()).fight
    expect(gm.can.extra).toHaveLength(1)
    expect(gm.can.endRound).toBe(true)
    expect((await t.fight({ do: 'endRound' })).fight.round).toBe(2)
  })
})

describe('a turn that starts with its card (VTTER-376)', () => {
  it('is under way as soon as the card is played, for everyone, and one undo takes back both', async () => {
    const t = table()
    await t.fight(START)
    t.deal({ [ANA_CHARACTER]: ['9:spades'], [BEN_CHARACTER]: ['4:clubs'] })
    const v = await t.fight({ do: 'play', hand: ANA_CHARACTER, card: '9:spades' }, ANA)
    expect(v.fight).toMatchObject({ active: ANA_CHARACTER, can: { begin: [], stop: true } })
    for (const who of [GM, BEN]) expect((await t.view(who)).fight.active).toBe(ANA_CHARACTER)
    const back = await t.send({ undo: { n: (await t.view()).undo.n } })
    expect(back.fight.active).toBeNull()
    expect(back.fight.hands.find((h: any) => h.key === ANA_CHARACTER).cards).toEqual(['9:spades'])
  })

  it('waits for the dice a turn starts with, where its player throws their own', async () => {
    for (const byHand of [true, false]) {
      const t = table()
      await t.fight(START)
      t.deal({ [ANA_CHARACTER]: ['9:spades'] })
      const ana = t.state().fight!.state.entities.find(e => e.id === ANA_CHARACTER)!
      ana.conditions.push({ name: 'aflame', carried: {} })
      t.state().characters[ANA_CHARACTER]!.values.conditions = ['aflame']
      const v = await t.fight({ do: 'play', hand: ANA_CHARACTER, card: '9:spades', ...(byHand ? { byHand } : {}) }, ANA)
      if (!byHand) { expect(v.fight.active).toBe(ANA_CHARACTER); continue }
      expect(v.fight).toMatchObject({ active: null, waiting: { kind: 'throw', cancel: false } })
      expect((await t.fight({ do: 'throw' }, ANA)).fight.active).toBe(ANA_CHARACTER)
    }
  })
})

describe('the GM ends a fight whenever they like', () => {
  const same = async (t: ReturnType<typeof table>) => {
    expect((await t.post({ fight: END }, ANA)).status).toBe(403)
    const v = await t.fight(END)
    expect(v.fight).toBeNull()
    expect(v.fightSetup).toBeDefined()
    for (const who of [ANA, BEN]) expect((await t.view(who)).ended.text).toBe('The GM ended the fight')
    // And another starts straight away.
    const again = await t.fight(START)
    expect(again.fight.round).toBe(1)
    expect(again).not.toHaveProperty('ended')
  }

  it('before everyone has drawn, with every enemy standing', async () => {
    const t = table()
    const v = await t.fight(START)
    expect(drawn(v)).not.toContain(ANA_CHARACTER)
    await same(t)
  })

  it('while a roll waits for a player', async () => {
    const t = table()
    await t.fight(START)
    for (let i = 0; i < 80 && t.state().fight!.pending === undefined; i++) await t.step()
    expect(t.state().fight!.pending!.kind).toBe('roll')
    await same(t)
  })

  it('while a question waits, or dice in a player\'s hand', async () => {
    const t = table()
    await t.fight(START)
    await t.fight({ do: 'draw', hand: ANA_CHARACTER, byHand: true }, ANA)
    expect((await t.view(ANA)).fight.waiting.kind).toBe('throw')
    // Nobody else learns what is thrown, only that it waits.
    expect((await t.view(BEN)).fight.waiting).toMatchObject({ kind: 'other' })
    await same(t)
  })

  it('keeps how it ended until the table moves on, and undoes it whole', async () => {
    const t = table()
    await t.fight(START)
    const { n } = (await t.fight(END)).ended
    expect((await t.send({ character: { id: ANA_CHARACTER, set: { grit: 2 } } }, GM)).ended.n).toBe(n)
    expect(await t.send({ dice: { throw: { d6: 1 } } })).toHaveProperty('ended')
    expect(await t.send({ scene: { do: 'open', title: 'Down the well', end: false } })).not.toHaveProperty('ended')
    await t.fight(START)
    await t.fight(END)
    const back = await t.send({ undo: { n: (await t.view()).undo.n } })
    expect(back.fight.round).toBe(1)
    expect(back).not.toHaveProperty('ended')
  })
})

describe('the last enemy defeated', () => {
  it('closes the fight for everyone, with the last dice each may see, and the GM can start another', async () => {
    const t = table()
    await t.fight(START)
    await t.fight({ do: 'correct', entity: 'grubbin-1', property: 'grit', value: 0 })
    expect((await t.view()).fight.over).toBeNull()
    const v = await t.fight({ do: 'correct', entity: 'grubbin-2', property: 'grit', value: 0 })
    expect(v.fight).toBeNull()
    for (const who of [GM, ANA, BEN]) expect((await t.view(who)).ended.text).toBe('The characters win')
    expect(await t.log(ANA)).toContain('The fight ended')
    expect((await t.fight(START)).fight.round).toBe(1)
  })

  it('never closes one with an enemy and a character still in it, however long it goes on', async () => {
    const t = table()
    const again = table()
    const both = (of: typeof t) => expect(new Set(of.state().fight!.state.entities.filter(e => e.inPlay).map(e => e.values.side)).size).toBe(2)
    await t.fight(START)
    for (let i = 0; i < 12; i++) {
      await t.step()
      both(t)
    }
    // Playing every card of many rounds takes hundreds of requests, so these rounds have none left to play.
    await again.fight(START)
    for (let round = 1; round <= 8; round++) {
      again.deal({})
      expect((await again.send({ character: { id: ANA_CHARACTER, set: { grit: round } } })).fight.round).toBe(round + 1)
      both(again)
    }
  })

  it('waits for the session to go on', async () => {
    const t = table()
    await t.fight(START)
    t.deal({})
    const { rev } = await t.view()
    expect((await t.w.call('POST', `/games/${G1}/live/pause`, GM, { rev })).status).toBe(200)
    expect((await t.send({ character: { id: ANA_CHARACTER, set: { grit: 2 } } })).fight.round).toBe(1)
  })
})

describe('who draws a hand', () => {
  const choose = (t: ReturnType<typeof table>, who: string, draw: unknown) => t.post({ rolling: { draw } }, who)

  it('draws for whoever chose it, waits for the rest, and does so again each round', async () => {
    const t = table()
    expect((await choose(t, ANA, true)).body.autoDraw).toBe(true)
    let v = await t.fight(START)
    expect(drawn(v)).toEqual([ANA_CHARACTER, 'grubbin-1', 'grubbin-2'].sort())
    expect((await t.post({ fight: { do: 'draw', hand: ANA_CHARACTER } }, ANA)).status).toBe(400)
    // Nobody draws for Ben but Ben and the GM.
    expect((await t.post({ fight: { do: 'draw', hand: BEN_CHARACTER } }, ANA)).status).toBe(403)
    v = await t.fight({ do: 'draw', hand: BEN_CHARACTER })
    expect(drawn(v)).toContain(BEN_CHARACTER)
    t.deal({ [ANA_CHARACTER]: ['9:spades'] })
    v = await t.fight({ do: 'hold', hand: ANA_CHARACTER, card: '9:spades' }, ANA)
    expect(v.fight.round).toBe(2)
    expect(drawn(v)).toEqual([ANA_CHARACTER, 'grubbin-1', 'grubbin-2'].sort())
  })

  it('keeps each player\'s own choice apart from their checks, and tells nobody else of it', async () => {
    const t = table()
    const before = await t.view(BEN)
    expect(before.autoDraw).toBe(false)
    expect((await t.post({ rolling: { draw: true, memberId: BEN, playerId: BEN }, ownerId: BEN }, ANA)).body).toMatchObject({ autoDraw: true, autoRoll: false })
    for (const who of [GM, BEN]) {
      const v = await t.view(who)
      expect(v.autoDraw).toBe(false)
      expect(v.lastChange).toEqual(before.lastChange)
      expect(JSON.stringify(v)).not.toContain(ANA)
    }
    expect(t.state().autoDraw).toEqual([ANA])
    expect((await t.send({ rolling: { auto: true } }, ANA))).toMatchObject({ autoDraw: true, autoRoll: true })
    expect((await choose(t, ANA, 'yes')).status).toBe(400)
    expect((await t.post({ rolling: {} }, ANA)).status).toBe(400)
    expect((await choose(t, EVE, true)).status).toBe(404)
    await t.w.call('DELETE', `/games/${G1}/members/${t.w.profiles[ANA]!.playerId}`, ANA)
    expect(t.state().autoDraw).toEqual([])
  })
})

describe('the GM\'s hand, as players see it', () => {
  it('shows every card but one up a sleeve, and nothing else that was hidden about a foe', async () => {
    const t = table()
    await t.fight(BOSS)
    t.deal({ pocketwarden: ['K:clubs', '4:hearts'], grubbin: ['7:hearts'] })
    await t.fight({ do: 'hold', hand: t.handOf('pocketwarden').key, card: 'K:clubs' })
    const { text, body } = await t.w.call('GET', `/games/${G1}/live`, ANA)
    const hand = body.fight.hands.find((h: any) => h.members.includes('pocketwarden'))
    expect(hand).toMatchObject({ cards: ['4:hearts'], sleeved: [null] })
    expect(text).not.toContain('K:clubs')
    expect(body.fight.order.turns.flatMap((x: any) => x.cards ?? [])).toContain('4:hearts')
    expect(body.fight.entities.filter((e: any) => e.side === body.fight.sides[1]).flatMap((e: any) => e.values)).toEqual([])
    expect(await t.log(ANA)).not.toContain('K')
    // The GM reads their own, and no foe passes a card to another.
    const gm = (await t.view()).fight
    expect(gm.hands.find((h: any) => h.members.includes('pocketwarden')).sleeved).toEqual(['K:clubs'])
    expect((await t.post({ fight: { do: 'pass', hand: t.handOf('pocketwarden').key, card: '4:hearts', to: t.handOf('grubbin').key } })).status).toBe(400)
  })
})
