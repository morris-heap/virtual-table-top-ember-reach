// A fight at a Game's live table (VTTER-36): saved sheets and an adventure's foes become Entities, the requests run
// through the engine with who-may-do-what checked, and each member's view hides what they may not see.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../../api/src/sheet.ts'
import { sheetMaxima } from '../../../../api/src/sheet-maxima.ts'
import fights from '../../../../data/gamesets/fights.json'
import pocketwarden from '../../../../data/adventures/pocketwarden.json'
import pregens from '../../../../data/pregens.json'
import {
  applyFight, buildFight, type Fight, type FightAlly, FightError, type FightFoe, type FightRequest, type FightRules, fightEngine, fightLive,
  fightView, joinFight, leaveFight, type LiveValue, loadFightRules, type Viewer,
} from './fight.ts'
import { type Engine, rowOf } from './load.ts'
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

/** The row of what a character has in hand. */
const weapon = (engine: Engine, row: Record<string, unknown>) => rowOf(engine, 'weapons', String(row[def.characters.attacks!.held]))

describe('a saved character in a fight', () => {
  it('fills the same row as the playtest packet gives that character', () => {
    const fight = newFight()
    const engine = fightEngine(rules, fight)
    const mine = rowOf(engine, def.characters.table, 'bram')!
    const packet = rowOf(rules.engine, def.characters.table, 'bram-ashguard')!
    for (const k of ['might', 'grace', 'wits', 'lore', 'spirit', 'presence', 'melee', 'athletics', 'signature', 'casting', 'talents', 'armorDodge', 'shieldDodge', 'maxGrit', 'maxEmber']) {
      expect(mine[k], k).toEqual(packet[k])
    }
    // The weapon is the sheet's own attack, which the rules agree with. It rolls the die it shows, in either grip.
    const held = weapon(engine, packet)!
    expect(weapon(engine, mine)).toEqual({ ...held, twoHandedDie: held.die })
  })

  it('reads a caster\'s spells, casting Attribute and Ancestry', () => {
    const fight = newFight()
    const engine = fightEngine(rules, fight)
    const mine = rowOf(engine, def.characters.table, 'tally')!
    const packet = rowOf(rules.engine, def.characters.table, 'tally-brasswick')!
    for (const k of ['casting', 'spells', 'hollow']) expect(mine[k], k).toEqual(packet[k])
    expect(weapon(engine, mine)).toEqual(weapon(engine, packet))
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

  it('shows a player the foe\'s hand, but for a card up its sleeve, and never the foe\'s values (VTTER-360)', () => {
    const fight = drawn(newFight())
    const player = fightView(rules, fight, ANNA)
    const gm = fightView(rules, fight, GM)
    const foeHand = (v: typeof gm) => v.hands.find((h) => h.side === def.sides[1])!
    expect(foeHand(player).cards.length).toBeGreaterThan(0)
    expect(foeHand(player).cards).toEqual(foeHand(gm).cards)
    const [card] = foeHand(gm).cards as [string]
    const held = applyFight(rules, fight, { do: 'hold', hand: foeHand(gm).key, card }, GM, seeded(1))
    const after = fightView(rules, held, ANNA)
    expect(foeHand(after).sleeved).toEqual([null])
    expect(JSON.stringify(after)).not.toContain(`"${card}"`)
    // The cards are open, and still no foe can hand one on.
    expect(gm.can.pass.filter((p) => p.hand === foeHand(gm).key)).toEqual([])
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
function playOut(start: Fight, seed: number, limit = 3000, byHand?: true): { fight: Fight; rolledByPlayers: number; throws: number } {
  let throws = 0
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
      else if (w?.kind === 'roll') { request = { do: 'roll', byHand }; rolledByPlayers++ }
      else if (w?.kind === 'throw') { request = { do: 'throw' }; throws++ }
      else if (w) continue
      else if (view.can.draw.length) request = { do: 'draw', hand: view.can.draw[0]! }
      else if (view.can.play.length) request = { do: 'play', hand: view.can.play[0]!.hand, card: view.can.play[0]!.card }
      else if (view.can.begin.length) request = { do: 'begin', entity: view.can.begin[0]!, byHand }
      else if (view.turn) {
        const attack = view.can.actions.find((a) => a.entity === view.active && !a.anyTime && a.targets?.length && /attack/.test(a.action) && !/spark|all-in|land/.test(a.action))
        const left = view.turn.spends.find((x) => x.usable)
        request = attack ? { do: 'act', entity: attack.entity, action: attack.action, target: attack.targets![0]!, byHand }
          : left ? { do: 'skip', property: left.id } : { do: 'endTurn' }
      } else if (view.can.finish) request = { do: 'finish' }
      else if (view.can.endRound) request = { do: 'endRound' }
      if (!request) continue
      fight = applyFight(rules, fight, request, v, rng)
      moved = true
      break
    }
    if (!moved) throw new Error(`Nobody can move: ${JSON.stringify(fightView(rules, fight, GM).can)}`)
  }
  return { fight, rolledByPlayers, throws }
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

  it('shows Defense, 12 + Dodge, only in Dice-rolling style, and tells a player the GM\'s total but no die or target', () => {
    const shown = (fight: Fight) => fightView(rules, fight, GM).entities[0]!.values
    const at = (fight: Fight, label: string) => shown(fight).find((v) => v.label === label)?.text
    const dice = newFight(12, { gmStyle: 'dice' })
    expect(Number(at(dice, 'Defense'))).toBe(12 + Number(at(dice, 'Dodge')))
    expect(at(newFight(12), 'Defense')).toBeUndefined()
    const lines = (viewer: typeof GM, fight: Fight) => fightView(rules, fight, viewer).log.map((l) => l.text).filter((t) => t.startsWith('The GM rolls'))
    const played = playOut(dice, 12, 60).fight
    expect(lines(GM, played).some((t) => / against \d+$/.test(t))).toBe(true)
    const heard = lines({ id: 'ana', gm: false }, played)
    expect(heard.length).toBeGreaterThan(0)
    for (const line of heard) expect(line).toMatch(/^The GM rolls -?\d+$/)
    expect(lines(GM, playOut(newFight(12), 12, 60).fight)).toEqual([])
  })

  it('stores as JSON and goes on the same: a fight resumes where it stopped', () => {
    const half = playOut(newFight(13), 13, 40).fight
    const stored = JSON.parse(JSON.stringify(half)) as Fight
    expect(fightView(rules, stored, GM)).toEqual(fightView(rules, half, GM))
    expect(playOut(stored, 14).fight.state.over).not.toBeNull()
 }, 60_000)
})

describe('dice thrown by hand (VTTER-301)', () => {
  const ready = (gmStyle = 'storyteller') => {
    const fight = newFight(1, { gmStyle })
    fight.state.turn.active = 'bram'
    return fight
  }
  const strike = { do: 'act', entity: 'bram', action: 'attack', target: 'pocketwarden', byHand: true } as const
  /** Dice that land on these faces, in this order. */
  const faces = (...rolls: [number, number][]) => () => { const [face, sides] = rolls.shift()!; return (face - 0.5) / sides }
  const none: Rng = () => { throw new Error('Nothing is rolled yet') }

  it('rolls nothing until the throw, then the damage only once the hit is known', () => {
    let fight = applyFight(rules, ready(), strike, ANNA, none)
    expect(fightView(rules, fight, ANNA).waiting).toMatchObject({ kind: 'throw', dice: [{ sides: 20, count: 1 }], cancel: true })
    fight = applyFight(rules, fight, { do: 'throw' }, ANNA, faces([19, 20]))
    // Everyone sees that die land before the damage is thrown, and there is no going back.
    for (const v of [ANNA, BEN, GM]) expect(fightView(rules, fight, v).rolls.at(-1)).toMatchObject({ sides: 20, dice: [{ face: 19 }] })
    const next = fightView(rules, fight, ANNA).waiting
    expect(next).toMatchObject({ kind: 'throw', cancel: false })
    expect(next!.kind === 'throw' && next!.dice[0]!.sides).not.toBe(20)
    expect(() => applyFight(rules, fight, { do: 'cancel' }, ANNA, none)).toThrow(FightError)
    const n = fightView(rules, fight, BEN).rolls.at(-1)!.n
    while (fightView(rules, fight, ANNA).waiting?.kind === 'throw') fight = applyFight(rules, JSON.parse(JSON.stringify(fight)) as Fight, { do: 'throw' }, ANNA, () => 0.4)
    expect(fight.pending).toBeUndefined()
    expect(fightView(rules, fight, BEN).rolls.find((r) => r.n === n)).toMatchObject({ sides: 20, dice: [{ face: 19 }] })
  })

  it('throws a check\'s extra dice with it', () => {
    const fight = ready()
    fight.state.entities.find((e) => e.id === 'bram')!.conditions.push({ name: 'blinded', carried: {} })
    expect(fightView(rules, applyFight(rules, fight, strike, ANNA, none), ANNA).waiting)
      .toMatchObject({ kind: 'throw', dice: [{ sides: 20, count: 1 }, { sides: 4, count: 1, look: 'peril' }] })
  })

  it('is thrown by its owner, or the GM for them, and by nobody else', () => {
    const fight = applyFight(rules, ready(), strike, ANNA, none)
    expect(fightView(rules, fight, BEN).waiting).toEqual({ kind: 'other', text: 'Waiting for Bram Ashguard to roll', cancel: false })
    expect(fightView(rules, fight, GM).waiting).toMatchObject({ kind: 'other', roll: true })
    expect(() => applyFight(rules, fight, { do: 'throw' }, BEN, seeded(1))).toThrow(expect.objectContaining({ status: 403 }))
    expect(() => applyFight(rules, fight, { do: 'answer', value: 20 }, ANNA, seeded(1))).toThrow(FightError)
    expect(() => applyFight(rules, fight, { do: 'throw' }, GM, seeded(1))).not.toThrow()
    expect(() => applyFight(rules, ready(), { do: 'throw' }, ANNA, seeded(1))).toThrow(FightError)
  })

  it('keeps the dice the GM throws for a foe from the players', () => {
    let fight = ready('dice')
    fight.state.turn.active = 'pocketwarden'
    const attack = fightView(rules, fight, GM).can.actions.find((a) => a.entity === 'pocketwarden' && a.targets?.includes('bram') && /attack/.test(a.action))!
    fight = applyFight(rules, fight, { do: 'act', entity: attack.entity, action: attack.action, target: 'bram', byHand: true }, GM, none)
    fight = applyFight(rules, fight, { do: 'throw' }, GM, () => 0.9)
    expect(fight.pending).toBeDefined()
    expect(fightView(rules, fight, GM).rolls).not.toEqual([])
    expect(fightView(rules, fight, ANNA).rolls).toEqual([])
    expect(fightView(rules, fight, ANNA).waiting).toMatchObject({ kind: 'other', text: 'Waiting for the GM to roll' })
  })

  it.each(['storyteller', 'dice'])('comes out just as the app rolling it would, a whole fight long (%s)', (gmStyle) => {
    const app = playOut(newFight(21, { gmStyle }), 21)
    const hand = playOut(newFight(21, { gmStyle }), 21, 3000, true)
    expect(hand.throws).toBeGreaterThan(app.rolledByPlayers)
    expect(hand.fight.state).toEqual(app.fight.state)
  }, 60_000)
})

describe('attacks from the sheet in a fight (VTTER-89)', () => {
  const armed = () => {
    const c = character('bram', 'Bram Ashguard', 'anna')
    const lines = c.sheet.attacks as Record<string, string>[]
    c.sheet = { ...c.sheet, attacks: [lines[0], { ...lines[0]!, name: 'Dagger', damage: 'd6 + 9' }] }
    const fight = buildFight(rules, { characters: [c, character('tally', 'Tally Brasswick', 'ben')], foes: [foe('grubbin', 2)], table, setup: { gmStyle: 'storyteller' } }, seeded(1))
    fight.state.turn.active = 'bram'
    return fight
  }
  const swap = (view: ReturnType<typeof fightView>, name: string) => {
    const a = view.attacks.find((x) => x.name === name)!
    return { do: 'act', entity: a.entity, action: a.action, row: a.row } as FightRequest
  }

  it('lists a player\'s own, the first in hand, and changes to another when they pick it', () => {
    const fight = armed()
    const view = fightView(rules, fight, ANNA)
    expect(view.attacks.map((a) => [a.entity, a.name, a.inHand, a.can])).toEqual([['bram', 'Sword', true, false], ['bram', 'Dagger', false, true]])
    expect(view.attacks[1]!.warnings).toHaveLength(1)
    // The action that attacks with it is one of those on offer.
    expect(view.can.actions.map((a) => a.action)).toContain(view.attacks[0]!.strike)
    expect(view.can.actions.map((a) => a.action)).not.toContain(def.characters.attacks!.action)
    const after = fightView(rules, applyFight(rules, fight, swap(view, 'Dagger'), ANNA, seeded(2)), ANNA)
    expect(after.attacks.map((a) => a.inHand)).toEqual([false, true])
    expect(after.log.at(-1)!.text).toMatch(/Dagger/)
  })

  it('shows nobody another player\'s attacks, and lets nobody else change them', () => {
    const fight = armed()
    expect(fightView(rules, fight, BEN).attacks.every((a) => a.entity === 'tally')).toBe(true)
    expect(() => applyFight(rules, fight, swap(fightView(rules, fight, ANNA), 'Dagger'), BEN, seeded(2))).toThrow(expect.objectContaining({ status: 403 }))
  })

  it('rolls the weapon in hand, and tells every player the degree and the damage but never the target number', () => {
    let fight = armed()
    fight = applyFight(rules, fight, swap(fightView(rules, fight, ANNA), 'Dagger'), ANNA, seeded(2))
    // A d20 of 11, then d6s of 4: a Strong success. The last is the chip it draws, the first in the bag.
    const dice = [10.5 / 20, 3.5 / 6, 3.5 / 6, 0]
    fight = applyFight(rules, fight, { do: 'act', entity: 'bram', action: 'attack', target: 'grubbin-1' }, ANNA, () => dice.shift()!)
    for (const v of [ANNA, BEN]) {
      const view = fightView(rules, fight, v)
      const strong = rules.def.labels.degrees!.find((d) => d.id === 'strong')!
      expect(view.cards!.at(-1)).toMatchObject({ who: 'Bram Ashguard', results: [{ degree: strong.label, tone: strong.tone, text: `${4 + 4 + 9} damage to Grubbin 1. Drew a white chip.` }] })
      expect(JSON.stringify([view.cards, view.log])).not.toMatch(/against|Defense|Grit|target/)
    }
  })

  it('resumes a fight saved before attacks were read from the sheet', () => {
    const old = armed()
    delete old.attacks
    expect(fightView(rules, old, ANNA).attacks).toEqual([])
  })
})

describe('putting a value right by hand (VTTER-89)', () => {
  const start = () => buildFight(rules, { characters: [character('bram', 'Bram Ashguard', 'anna')], foes: [foe('grubbin')], table, setup: {} }, seeded(1))
  const grit = (fight: Fight) => fightView(rules, fight, GM).correct.find((c) => c.entity === 'grubbin')!
  const set = (fight: Fight, value: number, who = GM, over: object = {}) =>
    applyFight(rules, fight, { do: 'correct', entity: 'grubbin', property: 'grit', value, ...over } as FightRequest, who, seeded(2))

  it('is the GM\'s alone, and only the GM is sent the values', () => {
    const fight = start()
    expect(() => set(fight, 1, ANNA)).toThrow(expect.objectContaining({ status: 403 }))
    expect(fightView(rules, fight, ANNA).correct).toEqual([])
    const after = set(fight, 1)
    expect(grit(after).value).toBe(1)
    expect(JSON.stringify(fightView(rules, after, ANNA))).not.toMatch(/Grit":|grit/)
  })

  it('takes a whole number from 0 to its maximum, of a value the GameSet lists', () => {
    const fight = start()
    const { max } = grit(fight)
    expect(() => set(fight, max + 1)).toThrow(FightError)
    expect(() => set(fight, -1)).toThrow(FightError)
    expect(() => set(fight, 1, GM, { property: 'defense' })).toThrow(FightError)
    expect(() => set(fight, 1, GM, { entity: 'bram' })).toThrow(FightError)
    expect(() => set(fight, 1, GM, { entity: 'nobody' })).toThrow(FightError)
  })

  it('lets a foe go back to all it started with, even over the maximum its adventure gives', () => {
    const fight = buildFight(rules, { characters: [character('bram', 'Bram Ashguard', 'anna')], foes: [foe('bloatmice')], table, setup: {} }, seeded(1))
    const { value, max } = fightView(rules, fight, GM).correct[0]!
    expect(max).toBe(value)
    expect(() => set(fight, value, GM, { entity: 'bloatmice' })).not.toThrow()
  })

  it('takes a foe out at 0, and brings it and the fight back', () => {
    const ended = set(start(), 0)
    expect(ended.state.over).not.toBeNull()
    expect(ended.state.entities.find((e) => e.id === 'grubbin')!.inPlay).toBe(false)
    const back = set(ended, 3)
    expect(back.state.over).toBeNull()
    expect(back.state.entities.find((e) => e.id === 'grubbin')!.inPlay).toBe(true)
    expect(grit(back).value).toBe(3)
    expect(fightView(rules, back, ANNA).log.at(-1)!.text).toMatch(/Grubbin is back in the fight/)
  })
})

describe('the dice each member sees (VTTER-234)', () => {
  const rollOf = (fight: Fight, entry: object) => ({ ...fight, state: { ...fight.state, log: [...fight.state.log, { kind: 'roll', add: 0, total: 9, sides: 20, dice: [9], ...entry }] } }) as Fight
  const seen = (fight: Fight, viewer: Viewer) => fightView(rules, fight, viewer).rolls
  const lastOf = (fight: Fight) => fight.logStart + fight.state.log.length - 1

  it('gives everyone a character\'s roll, die for die, and never what it was against', () => {
    const fight = rollOf(newFight(), { entity: 'bram', dice: [6, 4], sides: 6, waves: [0, 1], look: 'x', total: 10, against: 14, margin: -4 })
    const mine = seen(fight, ANNA)
    expect(mine).toEqual([{ n: lastOf(fight), who: 'Bram Ashguard', label: '', sides: 6, dice: [{ face: 6, wave: 0 }, { face: 4, wave: 1 }], look: 'x', total: 10 }])
    expect(seen(fight, BEN)).toEqual(mine)
    expect(seen(fight, GM)).toEqual(mine)
  })

  it.each([['a foe\'s', { entity: 'pocketwarden' }], ['the GM\'s', { entity: 'bram', by: 'gm' }]])('keeps %s roll for the GM until they show it, still without its target', (_what, entry) => {
    const fight = rollOf(newFight(), { ...entry, against: 14, margin: -5 })
    expect(seen(fight, ANNA)).toEqual([])
    expect(seen(fight, GM)).toMatchObject([{ secret: true, dice: [{ face: 9 }] }])
    const shown = applyFight(rules, fight, { do: 'share', rolls: [lastOf(fight)] }, GM, seeded(1))
    expect(seen(shown, ANNA)).toEqual(seen(shown, GM))
    expect(seen(shown, ANNA)).toMatchObject([{ dice: [{ face: 9 }], total: 9 }])
    expect(JSON.stringify(seen(shown, ANNA))).not.toMatch(/secret|against|margin/)
    const line = (viewer: Viewer) => fightView(rules, shown, viewer).log.at(-1)!.text
    expect(line(GM)).toMatch(/9: 9 against 14$/)
    expect(line(ANNA)).toMatch(/9: 9$/)
  })

  it('lets only the GM show a roll, at any time, and only one that was theirs alone', () => {
    const fight = rollOf(newFight(), { entity: 'pocketwarden' })
    const share: FightRequest = { do: 'share', rolls: [lastOf(fight)] }
    expect(() => applyFight(rules, fight, share, ANNA, seeded(1))).toThrow(expect.objectContaining({ status: 403 }))
    const over = { ...fight, state: { ...fight.state, over: { winner: null } } } as Fight
    expect(seen(applyFight(rules, over, share, GM, seeded(1)), ANNA)).toHaveLength(1)
    const shown = applyFight(rules, fight, share, GM, seeded(1))
    for (const rolls of [[0], [lastOf(fight) + 1], share.rolls]) {
      expect(() => applyFight(rules, shown, { do: 'share', rolls }, GM, seeded(1))).toThrow(expect.objectContaining({ status: 400 }))
    }
  })

  it('shows no dice for a pick that isn\'t a die, such as a chip from the bag', () => {
    expect(seen(rollOf(newFight(), { entity: 'bram', sides: undefined }), GM)).toEqual([])
  })

  it('names a look for every one a fight rolls', () => {
    const played = playOut(newFight(15), 15).fight
    const looks = seen(played, GM).flatMap((r) => r.look ?? [])
    for (const look of looks) expect(def.labels.dice).toHaveProperty(look)
  }, 60_000)
})

describe('an ally (VTTER-232)', () => {
  const block = foe('grubbin').block as Record<string, any>
  const ally = (over: Partial<FightAlly> = {}): FightAlly => ({ id: 'ally:bram:grubbin', name: "Bram's Grubbin", leader: 'bram', owner: 'anna', block, ...over })
  const less = (def.allies!.fields.armorDodge as { less: number }).less
  const start = (allies: FightAlly[] = []) => buildFight(rules, { characters: [character('bram', 'Bram Ashguard', 'anna'), character('tally', 'Tally Brasswick', 'ben')], foes: [foe('grubbin', 2)], allies, table, setup: { gmStyle: 'storyteller' } }, seeded(1))
  const one = (fight: Fight, id: string) => fight.state.entities.find((e) => e.id === id)!
  const standing = (fight: Fight, side: string) => fight.state.entities.filter((e) => e.inPlay && String(e.values.side) === side).length

  it('fights on the characters\' side with its stat block turned into a character\'s bonuses', () => {
    const fight = start([ally()])
    const row = fight.rows[def.characters.table]![ally().id]!
    expect(row).toMatchObject({ leader: 'bram', maxGrit: block.grit, armorDodge: block.defense - less, attackBonus: block.attackDc - less })
    expect(one(fight, ally().id).values.side).toBe(def.sides[0])
    expect(fight.owners[ally().id]).toBe('anna')
  })

  it('takes over one of its kind mid-fight, with the Grit that one had left', () => {
    const fight = start()
    const kin = fight.state.entities.find((e) => e.table === def.foes.table)!
    kin.values.grit = 4
    const joined = joinFight(rules, fight, ally(), 'grubbin')
    expect(one(joined, ally().id).values.grit).toBe(4)
    expect(one(joined, kin.id).inPlay).toBe(false)
    expect([standing(joined, def.sides[0]!), standing(joined, def.sides[1]!)]).toEqual([3, 1])
    expect(() => joinFight(rules, joined, ally(), 'grubbin')).toThrow(FightError)
    // It is the same creature on the map (VTTER-262).
    expect(joinFight(rules, { ...fight, tokens: { m: { [kin.id]: 'e:a', other: 'e:b' } } }, ally(), 'grubbin').tokens).toEqual({ m: { [ally().id]: 'e:a', other: 'e:b' } })
  })

  it('leaves, and may come back', () => {
    const gone = leaveFight(start([ally()]), ally().id)
    expect(one(gone, ally().id).inPlay).toBe(false)
    expect(leaveFight(gone, ally().id)).toBe(gone)
    // Gone, not beaten: it lets go of its token, so nothing marks it (VTTER-306).
    expect(leaveFight({ ...start([ally()]), tokens: { m: { [ally().id]: 'e:a', other: 'e:b' } } }, ally().id).tokens).toEqual({ m: { other: 'e:b' } })
    expect(one(joinFight(rules, gone, ally()), ally().id).inPlay).toBe(true)
  })
})

describe('talents of the pre-made characters (VTTER-308)', () => {
  const start = () => {
    const fight = buildFight(rules, {
      characters: [character('odda', 'Odda Flintmaw', 'anna'), character('mako', 'Mako Dunnage', 'ben')],
      foes: [foe('pocketwarden')], table, setup: { gmStyle: 'storyteller' },
    }, seeded(3))
    const id = fight.state.entities.find((e) => e.table === def.foes.table)!.id
    return { fight, foe: id }
  }
  const turnOf = (fight: Fight, id: string): Fight => ({ ...fight, state: { ...fight.state, turn: { ...fight.state.turn, active: id } } })
  const act = (fight: Fight, request: Omit<Extract<FightRequest, { do: 'act' }>, 'do'>, viewer: Viewer) => applyFight(rules, fight, { do: 'act', ...request }, viewer, () => 0.5)

  it('knows the minerals on a sheet, and asks which one to swallow', () => {
    const { fight } = start()
    const asked = act(turnOf(fight, 'odda'), { entity: 'odda', action: 'crucible' }, ANNA)
    const known = pregens.heroes.find((h) => h.name === 'Odda Flintmaw')!.minerals!.map((m) => m.toLowerCase())
    expect(asked.pending).toMatchObject({ kind: 'question', question: { options: known } })
    const held = applyFight(rules, asked, { do: 'answer', value: 'sulfur' }, ANNA, () => 0.5)
    expect(held.state.entities.find((e) => e.id === 'odda')!.conditions.map((c) => c.name)).toEqual(['sulfur'])
  })

  it('throws a Haymaker with the unarmed strike as the sheet writes it', () => {
    const { fight, foe: id } = start()
    const mako = turnOf(fight, 'mako')
    const row = mako.state.entities.find((e) => e.id === 'mako')!.row
    const inHand = mako.rows[def.characters.table]![row]![def.characters.attacks!.held]
    const after = act(mako, { entity: 'mako', action: 'haymaker', target: id }, BEN)
    expect(after.state.log.some((l) => l.kind === 'change' && l.property === def.characters.attacks!.held)).toBe(false)
    expect(weapon(fightEngine(rules, mako), { weapon: inHand })).toMatchObject({ bareHands: true })
    expect(after.state.entities.find((e) => e.id === id)!.conditions.map((c) => c.name)).toContain('prone')
  })
})
