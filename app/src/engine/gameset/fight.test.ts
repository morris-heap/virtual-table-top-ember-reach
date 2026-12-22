// A fight at a Game's live table (VTTER-36): saved sheets and an adventure's foes become Entities, the requests run
// through the engine with who-may-do-what checked, and each member's view hides what they may not see.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../../api/src/sheet.ts'
import { sheetMaxima } from '../../../../api/src/sheet-maxima.ts'
import fights from '../../../../data/gamesets/fights.json'
import pocketwarden from '../../../../data/adventures/pocketwarden.json'
import pregens from '../../../../data/pregens.json'
import {
  applyFight, buildFight, type Fight, FightError, type FightFoe, type FightRequest, type FightRules, fightEngine, fightLive,
  fightView, type LiveValue, loadFightRules, type Viewer,
} from './fight.ts'
import { rowOf } from './load.ts'
import type { Rng } from './types.ts'

const rules: FightRules = loadFightRules(fights.gameSets.emberreach)
const { def } = rules

/** A seeded RNG, so a fight replays exactly. */
function seeded(seed: number): Rng {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** A playtest character's sheet as the API stores it. */
const sheet = (name: string) => parseSheet(pregens.heroes.find((h) => h.name === name)) as unknown as Record<string, unknown>
const character = (id: string, name: string, owner: string) => {
  const s = sheet(name)
  const maxima = sheetMaxima(s)
  return {
    id, name, owner, sheet: s, maxima,
    live: {
      grit: maxima.grit ?? 0, ember: maxima.ember ?? 0, wounds: [], deathFails: 0, down: false, stable: false, supplyDie: 'd8',
      chips: { white: 3, red: 1, blue: 0, mythic: 0 }, conditions: [], oathSpent: false, oathbreaks: 0, leftPlay: null,
    } as Record<string, LiveValue>,
  }
}
const foe = (id: string, count = 1): FightFoe => {
  const block = pocketwarden.enemies.find((e) => e.id === id)! as unknown as Record<string, unknown>
  return { id, name: String(block.name), count, block }
}
const table = { live: { dread: { white: 2, red: 0, blue: 1 } }, bag: { white: 20, red: 12, blue: 8 }, pot: { white: 2, red: 0, blue: 1 }, apartHeld: 0, apartPot: 0, used: [] as string[] }

const GM: Viewer = { id: 'gm', gm: true }
const ANNA: Viewer = { id: 'anna', gm: false }
const BEN: Viewer = { id: 'ben', gm: false }

function newFight(seed = 1, setup: Record<string, string> = { gmStyle: 'storyteller' }) {
  return buildFight(rules, {
    characters: [character('bram', 'Bram Ashguard', 'anna'), character('tally', 'Tally Brasswick', 'ben')],
    foes: [foe('pocketwarden')],
    table,
    setup,
  }, seeded(seed))
}

describe('a saved character in a fight', () => {
  it('fills the same row as the playtest packet gives that character', () => {
    const fight = newFight()
    const engine = fightEngine(rules, fight)
    const mine = rowOf(engine, def.characters.table, 'bram')!
    const packet = rowOf(rules.engine, def.characters.table, 'bram-ashguard')!
    for (const k of ['might', 'grace', 'wits', 'lore', 'spirit', 'presence', 'melee', 'athletics', 'signature', 'casting', 'talents', 'armorDodge', 'shieldDodge', 'weapon', 'maxGrit', 'maxEmber']) {
      expect(mine[k], k).toEqual(packet[k])
    }
  })

  it('reads a caster\'s spells, casting Attribute and Ancestry', () => {
    const fight = newFight()
    const engine = fightEngine(rules, fight)
    const mine = rowOf(engine, def.characters.table, 'tally')!
    const packet = rowOf(rules.engine, def.characters.table, 'tally-brasswick')!
    for (const k of ['casting', 'spells', 'weapon', 'hollow']) expect(mine[k], k).toEqual(packet[k])
  })

  it('brings its live values in and sends them back the way the live table spells them', () => {
    const c = character('bram', 'Bram Ashguard', 'anna')
    c.live = { ...c.live, grit: 7, wounds: ['Might', ''], conditions: ['prone'], down: true }
    const fight = buildFight(rules, { characters: [c], foes: [foe('grubbin', 2)], table, setup: {} }, seeded(3))
    const out = fightLive(rules, fight, {
      wounds: { options: ['Might', 'Grace', 'Wits', 'Lore', 'Spirit', 'Presence'] },
      conditions: { options: ['prone', 'grabbed'] },
      chips: { apart: 'mythic' },
    })
    expect(out.characters.bram!.grit).toBe(7)
    expect(out.characters.bram!.wounds).toEqual(['Might'])
    expect(out.characters.bram!.down).toBe(true)
    expect(out.characters.bram!.conditions).toEqual(['prone'])
    expect(out.characters.bram!.chips).toEqual({ white: 3, red: 1, blue: 0, mythic: 0 })
    expect(out.pot).toEqual(table.pot)
    expect(out.bag).toEqual(table.bag)
  })

  it('numbers foes of one kind and gives them one hand', () => {
    const fight = buildFight(rules, { characters: [character('bram', 'Bram Ashguard', 'anna')], foes: [foe('grubbin', 3)], table, setup: {} }, seeded(4))
    expect(fight.state.entities.map((e) => fight.names[e.id])).toEqual(['Bram Ashguard', 'Grubbin 1', 'Grubbin 2', 'Grubbin 3'])
    const foeHands = Object.values(fight.state.cards!.hands).filter((h) => h.side === def.sides[1])
    expect(foeHands).toHaveLength(1)
  })

  it('keeps a library foe\'s own row, so its special rules stay', () => {
    const fight = newFight()
    const engine = fightEngine(rules, fight)
    expect(rowOf(engine, def.foes.table, 'pocketwarden')).toMatchObject(rowOf(rules.engine, def.foes.table, 'pocketwarden')!)
  })
})

describe('who may do what', () => {
  it('lets a player draw only their own hand, and the GM any', () => {
    const fight = newFight()
    expect(() => applyFight(rules, fight, { do: 'draw', hand: 'tally' }, ANNA, seeded(9))).toThrow(FightError)
    expect(() => applyFight(rules, fight, { do: 'draw', hand: 'bram' }, ANNA, seeded(9))).not.toThrow()
    const foeHand = Object.keys(fight.state.cards!.hands).find((k) => fight.state.cards!.hands[k]!.side === def.sides[1])!
    expect(() => applyFight(rules, fight, { do: 'draw', hand: foeHand }, ANNA, seeded(9))).toThrow(FightError)
    expect(() => applyFight(rules, fight, { do: 'draw', hand: foeHand }, GM, seeded(9))).not.toThrow()
  })

  it('keeps setting values by hand, conditions and ending the round to the GM', () => {
    const fight = newFight()
    for (const request of [
      { do: 'set', game: def.byHand[0]!.game, value: true },
      { do: 'condition', entity: 'bram', condition: 'prone', on: true },
      { do: 'endRound' },
    ] as FightRequest[]) {
      expect(() => applyFight(rules, fight, request, ANNA, seeded(9))).toThrow(expect.objectContaining({ status: 403 }))
    }
  })
})

describe('a request waiting on someone', () => {
  const waiting = (): Fight => ({
    ...newFight(),
    pending: { kind: 'question', request: { do: 'set', game: def.byHand[0]!.game, value: true }, by: 'gm', draws: [], answers: [], question: { kind: 'number', entity: 'bram', as: 'how-far', min: 1, max: 3 } },
  })

  it('is answered only by whoever controls the one it asks about', () => {
    const fight = waiting()
    expect(() => applyFight(rules, fight, { do: 'answer', value: 2 }, BEN, seeded(1))).toThrow(expect.objectContaining({ status: 403 }))
    expect(() => applyFight(rules, fight, { do: 'cancel' }, BEN, seeded(1))).toThrow(expect.objectContaining({ status: 403 }))
  })

  it('holds everything else back until it is answered', () => {
    expect(() => applyFight(rules, waiting(), { do: 'draw', hand: 'bram' }, ANNA, seeded(1))).toThrow(expect.objectContaining({ status: 409 }))
  })

  it('shows the question to its answerer and only who it waits on to everyone else', () => {
    const fight = waiting()
    expect(fightView(rules, fight, ANNA).waiting).toMatchObject({ kind: 'question', min: 1, max: 3, cancel: false })
    expect(fightView(rules, fight, BEN).waiting).toEqual({ kind: 'other', text: 'Waiting for Bram Ashguard', cancel: false })
    expect(fightView(rules, fight, GM).waiting).toMatchObject({ kind: 'question', cancel: true })
  })
})

describe('what each member sees', () => {
  const drawn = (fight: Fight) => [GM, ANNA, BEN].reduce((f, v) =>
    fightView(rules, f, v).can.draw.reduce((g, hand) => applyFight(rules, g, { do: 'draw', hand }, v, seeded(5)), f), fight)

  it('shows a player the foe\'s hand face down and never the foe\'s values', () => {
    const fight = drawn(newFight())
    const player = fightView(rules, fight, ANNA)
    const gm = fightView(rules, fight, GM)
    const foeHand = (v: typeof gm) => v.hands.find((h) => h.side === def.sides[1])!
    expect(foeHand(player).cards.length).toBeGreaterThan(0)
    expect(foeHand(player).cards.every((c) => c === null)).toBe(true)
    expect(foeHand(gm).cards.every((c) => typeof c === 'string')).toBe(true)
    const boss = (v: typeof gm) => v.entities.find((e) => e.id === 'pocketwarden')!
    expect(boss(player).values).toEqual([])
    expect(boss(gm).values.map((x) => x.label)).toContain('Grit')
    // Both players see both characters' cards: the party's hands are open.
    expect(player.hands.find((h) => h.key === 'tally')!.cards.every((c) => typeof c === 'string')).toBe(true)
  })

  it('never tells a player a target number', () => {
    const fight = drawn(newFight())
    const player = JSON.stringify(fightView(rules, fight, ANNA).log)
    expect(player).not.toMatch(/against/)
    expect(JSON.stringify(fightView(rules, fight, GM).log)).toMatch(/against/)
  })
})

/**
 * Plays a whole fight as its table would: every hand drawn by its own member, the top card played, each turn spent on an
 * attack (a foe's waits for its target's player to roll), questions answered with their first choice.
 */
function playOut(start: Fight, seed: number, limit = 3000): { fight: Fight; rolledByPlayers: number } {
  const rng = seeded(seed)
  let fight = start
  let rolledByPlayers = 0
  const members = [GM, ANNA, BEN]
  for (let i = 0; i < limit && !fight.state.over; i++) {
    let moved = false
    for (const v of members) {
      const view = fightView(rules, fight, v)
      const w = view.waiting
      let request: FightRequest | undefined
      if (w?.kind === 'question') request = { do: 'answer', value: w.options ? w.options[0]! : w.min! }
      else if (w?.kind === 'roll') { request = { do: 'roll' }; rolledByPlayers++ }
      else if (w) continue
      else if (view.can.draw.length) request = { do: 'draw', hand: view.can.draw[0]! }
      else if (view.can.play.length) request = { do: 'play', hand: view.can.play[0]!.hand, card: view.can.play[0]!.card }
      else if (view.can.begin.length) request = { do: 'begin', entity: view.can.begin[0]! }
      else if (view.active && view.can.endTurn) {
        const attack = view.can.actions.find((a) => a.entity === view.active && !a.anyTime && a.targets?.length && /attack/.test(a.action) && !/spark|all-in|land/.test(a.action))
        request = attack ? { do: 'act', entity: attack.entity, action: attack.action, target: attack.targets![0]! } : { do: 'endTurn' }
      } else if (view.can.finish) request = { do: 'finish' }
      else if (view.can.endRound) request = { do: 'endRound' }
      if (!request) continue
      fight = applyFight(rules, fight, request, v, rng)
      moved = true
      break
    }
    if (!moved) throw new Error(`Nobody can move: ${JSON.stringify(fightView(rules, fight, GM).can)}`)
  }
  return { fight, rolledByPlayers }
}

describe('what a card may do', () => {
  /** Every hand drawn, then the hands set as the test needs. */
  function dealt(hands: Record<string, { cards: string[]; sleeved?: string[] }>, own = rules) {
    let fight = newFight()
    for (const hand of Object.keys(fight.state.cards!.hands)) fight = applyFight(own, fight, { do: 'draw', hand }, GM, seeded(5))
    fight = structuredClone(fight)
    for (const [key, h] of Object.entries(hands)) Object.assign(fight.state.cards!.hands[key]!, { cards: h.cards, sleeved: h.sleeved ?? [] })
    return fight
  }
  const max = rules.engine.cards!.draw.max
  const cards = rules.engine.cards!.deck.ranks.map((r) => `${r}:${rules.engine.cards!.deck.suits[0]}`)

  it('offers only what the engine would take: no pass to a full hand', () => {
    const room = fightView(rules, dealt({ bram: { cards: [cards[0]!] }, tally: { cards: cards.slice(1, max) } }), ANNA)
    expect(room.can.pass).toEqual([{ hand: 'bram', card: cards[0], to: ['tally'] }])
    const full = fightView(rules, dealt({ bram: { cards: [cards[0]!] }, tally: { cards: cards.slice(1, max + 1) } }), ANNA)
    expect(full.can.pass).toEqual([])
  })

  it('offers a sleeve while a card can go there, a full one by swapping, and none in a game without sleeves', () => {
    const fight = dealt({ bram: { cards: [cards[0]!], sleeved: [cards[1]!] } })
    const view = fightView(rules, fight, ANNA)
    expect(view.sleeves).toBe(rules.engine.cards!.sleeves)
    expect(view.can.hold).toEqual([{ hand: 'bram', card: cards[0] }])
    const bare: FightRules = { ...rules, engine: { ...rules.engine, cards: { ...rules.engine.cards!, sleeves: 0 } } }
    const none = fightView(bare, dealt({ bram: { cards: [cards[0]!] } }), ANNA)
    expect([none.sleeves, none.can.hold]).toEqual([0, []])
  })
})

describe('a whole fight', () => {
  it('plays the boss fight to its end, the players rolling the dodges', () => {
    const { fight, rolledByPlayers } = playOut(newFight(11), 11)
    expect(fight.state.over).not.toBeNull()
    expect(rolledByPlayers).toBeGreaterThan(0)
    expect(fight.state.log.length).toBeLessThanOrEqual(200)
 }, 60_000)

  it('in Dice-rolling style the foes\' attacks wait for nobody', () => {
    const { fight, rolledByPlayers } = playOut(newFight(12, { gmStyle: 'dice' }), 12)
    expect(fight.state.over).not.toBeNull()
    expect(rolledByPlayers).toBe(0)
 }, 60_000)

  it('stores as JSON and goes on the same: a fight resumes where it stopped', () => {
    const half = playOut(newFight(13), 13, 40).fight
    const stored = JSON.parse(JSON.stringify(half)) as Fight
    expect(fightView(rules, stored, GM)).toEqual(fightView(rules, half, GM))
    expect(playOut(stored, 14).fight.state.over).not.toBeNull()
 }, 60_000)
})
