// A fight at the live table (VTTER-36, ADR 0020): the GM and two players run the Pocketwarden fight through the API, each
// re-reading the table between changes as a reload would. Who may do what, what each sees, and the live values the fight
// keeps in step are checked on the way.
import { describe, expect, it } from 'vitest'
import characterData from '../../data/character.json'
import equipment from '../../data/gamesets/emberreach/equipment.json'
import pregens from '../../data/pregens.json'
import { gameSettingsOf } from '../src/game-settings.ts'
import type { GameRecord } from '../src/game.ts'
import { playing } from './playing.ts'
import { nextMove } from './next-move.ts'
import { handle, type CharacterStore, type Deps, type GameStore, type LiveStore, type LogStore, type ProfileStore } from '../src/handler.ts'
import type { LiveState } from '../src/live.ts'
import { settlePot } from '../src/fight.ts'
import { toLogView, type LogRecord } from '../src/table-log.ts'
import type { ProfileRecord } from '../src/profile.ts'
import { parseSheet, type CharacterRecord } from '../src/sheet.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const BEN = 'sub-ben-0003'
const EVE = 'sub-eve-0004' // never a member
const CAL = 'sub-cal-0005'
const DEE = 'sub-dee-0006'
const G1 = '11111111-1111-4111-8111-111111111111'
const ANA_CHARACTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEN_CHARACTER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CAL_CHARACTER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const DEE_CHARACTER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

/** A playtest character, saved as the API stores one. */
function character(ownerId: string, id: string, name: string): CharacterRecord {
  const sheet = parseSheet(pregens.heroes.find(h => h.name === name))
  return { ...sheet, id, ownerId, createdAt: 'x', updatedAt: 'x' }
}

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function world(seed = 1, { four = false } = {}) {
  const characters = new Map<string, CharacterRecord>([
    [`${ANA}/${ANA_CHARACTER}`, character(ANA, ANA_CHARACTER, 'Bram Ashguard')],
    [`${BEN}/${BEN_CHARACTER}`, character(BEN, BEN_CHARACTER, 'Tally Brasswick')],
    [`${CAL}/${CAL_CHARACTER}`, character(CAL, CAL_CHARACTER, 'Corrin Thistlewhit')],
    [`${DEE}/${DEE_CHARACTER}`, character(DEE, DEE_CHARACTER, 'Tamsin Hale')],
  ])
  const store = {
    get: async (o: string, id: string) => characters.get(`${o}/${id}`) ?? null,
    save: async () => { throw new Error('a fight never writes a character record') },
  } as unknown as CharacterStore
  const profiles: Record<string, ProfileRecord> = Object.fromEntries([GM, ANA, BEN, EVE, CAL, DEE].map((id, i) => [
    id, { displayName: id.split('-')[1], gameMaster: id === GM, playerId: `EMBER-${'ABCDEF'[i]}AAA2`, createdAt: 'x', updatedAt: 'x' },
  ]))
  const profileStore = { getOrCreate: async (o: string) => profiles[o], peek: async (o: string) => profiles[o] ?? null } as unknown as ProfileStore
  const game = {
    id: G1, ownerId: GM, name: 'Table', adventure: { source: 'builtin', id: 'pocketwarden' }, visibility: 'private', solo: false,
    listed: false, memberIds: four ? [GM, ANA, BEN, CAL, DEE] : [GM, ANA, BEN], createdAt: 'x', updatedAt: 'x',
  } as GameRecord
  const chosen: Record<string, string> = { [ANA]: ANA_CHARACTER, [BEN]: BEN_CHARACTER, [CAL]: CAL_CHARACTER, [DEE]: DEE_CHARACTER }
  const gameStore = {
    getForMember: async (u: string, id: string) => (id === G1 && game.memberIds.includes(u) ? game : null),
    charactersOf: async (_g: string, memberIds: string[]) => Object.fromEntries(memberIds.filter(m => chosen[m]).map(m => [m, chosen[m]])),
    save: async (_gm: string, _id: string, draft: object) => Object.assign(game, draft),
  } as unknown as GameStore
  const states = new Map<string, LiveState>()
  const liveStore: LiveStore = {
    glimpses: async () => ({}),
    get: async (gm, id) => structuredClone(states.get(`${gm}/${id}`) ?? playing()),
    save: async (gm, id, state) => {
      if ((states.get(`${gm}/${id}`)?.rev ?? 0) !== state.rev - 1) return false
      states.set(`${gm}/${id}`, structuredClone(state))
      return true
    },
    issueTicket: async () => 'f'.repeat(32),
  }
  const logged: LogRecord[] = []
  const logStore = {
    add: async (_gm: string, _id: string, type: LogRecord['type'], from: string, author: string, text: string, gmOnly?: boolean, roll?: LogRecord['roll']) => {
      const record = { id: `${logged.length}`, type, from, author, text, createdAt: 'x', hidden: false, ...(gmOnly ? { gmOnly: true as const } : {}), ...(roll ? { roll } : {}) }
      logged.push(record)
      return record
    },
  } as unknown as LogStore
  const deps: Deps = {
    store, profiles: profileStore, games: gameStore, presence: { beat: async () => {}, presenceOf: async () => ({}) },
    adventures: {} as never, maps: {} as never, friends: {} as never, chat: {} as never, portraits: {} as never,
    live: { store: liveStore, nudge: async () => {}, socketUrl: null, rng: seeded(seed) },
    log: logStore,
    allowedOrigins: [ORIGIN],
    verifyToken: async t => (t.startsWith('token-') ? t.slice(6) : null),
  }
  const call = async (method: string, path: string, who: string, body?: unknown) => {
    const res = await handle(new Request(`https://api.test${path}`, {
      method, headers: { Origin: ORIGIN, Authorization: `Bearer token-${who}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), deps)
    const text = await res.text()
    return { status: res.status, text, body: text ? JSON.parse(text) : null }
  }
  const live = (who: string) => call('GET', `/games/${G1}/live`, who)
  /** Sends a fight change from the table's current number. */
  const fight = async (who: string, change: unknown) => {
    const rev = (await live(who)).body.rev
    return call('POST', `/games/${G1}/live`, who, { rev, fight: change })
  }
  return { call, live, fight, states, logged, game }
}

const START = { do: 'start', foes: [{ id: 'pocketwarden', count: 1 }], setup: { gmStyle: 'storyteller' } }

describe('starting a fight', () => {
  it('offers the GM the adventure\'s foes, and nobody else; the GM style is the Game\'s (VTTER-220)', async () => {
    const w = world()
    const gm = await w.live(GM)
    expect(gm.body.fight).toBeNull()
    expect(gm.body.fightSetup.foes.map((f: { id: string }) => f.id)).toContain('pocketwarden')
    expect(gm.body.fightSetup.setup).toEqual([])
    expect((await w.live(ANA)).body.fightSetup).toBeUndefined()
  })

  it('is the GM\'s alone, and a stranger learns nothing', async () => {
    const w = world()
    const refused = await w.fight(ANA, START)
    expect(refused.status, refused.text).toBe(403)
    expect((await w.call('POST', `/games/${G1}/live`, EVE, { rev: 0, fight: START })).status).toBe(404)
    const r = await w.fight(GM, START)
    expect(r.status).toBe(200)
    expect(r.body.fight.entities.map((e: { name: string }) => e.name)).toEqual(['Bram Ashguard', 'Tally Brasswick', 'The Pocketwarden'])
    expect((await w.fight(GM, START)).status).toBe(409)
  })

  it('refuses a foe the adventure doesn\'t have and a request it can\'t read', async () => {
    const w = world()
    expect((await w.fight(GM, { ...START, foes: [{ id: 'nobody-here', count: 1 }] })).status).toBe(400)
    expect((await w.fight(GM, { do: 'start', foes: [{ id: 'pocketwarden', count: 99 }] })).status).toBe(400)
    expect((await w.fight(GM, { do: 'conjure' })).status).toBe(400)
    const horde = Array.from({ length: 3 }, (_, i) => ({ id: ['grubbin', 'bloatmice', 'mistmimic'][i], count: 15 }))
    expect((await w.fight(GM, { do: 'start', foes: horde })).status).toBe(400)
  })

  it('refuses a change from an older number', async () => {
    const w = world()
    await w.fight(GM, START)
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, fight: { do: 'endRound' } })
    expect(r.status).toBe(409)
  })
})

describe('the GM style (VTTER-220)', () => {
  const style = (body: any) => body.fight.game.find((g: { label: string }) => g.label === setting.label).value
  const setting = gameSettingsOf()[0]
  const targets = gameSettingsOf().find(s => s.targets.length)!
  const other = setting.options.find(o => o.id !== setting.default)!

  it('is the Game\'s in every fight, whatever the request says', async () => {
    const w = world()
    const plain = await w.fight(GM, { ...START, setup: { [setting.id]: other.id } })
    expect(style(plain.body)).toBe(setting.options.find(o => o.id === setting.default)!.label)
    const w2 = world()
    w2.game.settings = { [setting.id]: other.id }
    expect(style((await w2.fight(GM, START)).body)).toBe(other.label)
    expect(style((await w2.live(ANA)).body)).toBe(other.label)
  })

  it('adds Defense, worked out from the sheet, to each character only where the GM rolls', async () => {
    const w = world()
    expect((await w.live(ANA)).body.characters.map((c: any) => c.numbers)).toEqual([[], []])
    w.game.settings = { gmStyle: 'dice' }
    const bram = pregens.heroes.find(h => h.name === 'Bram Ashguard')!
    const defense = 12 + bram.attributes.grace + equipment.armor.find(a => a.id === bram.armor)!.dodge + (bram.shield ? characterData.shieldDodge : 0)
    expect((await w.live(ANA)).body.characters[0].numbers).toEqual([{ label: 'Defense', value: defense }])
  })

  it('sends every member the numbers of the play layout, and nothing else of a sheet (VTTER-261)', async () => {
    const w = world()
    const bram = pregens.heroes.find(h => h.name === 'Bram Ashguard')!
    const dodge = bram.attributes.grace + equipment.armor.find(a => a.id === bram.armor)!.dodge + (bram.shield ? characterData.shieldDodge : 0)
    for (const who of [ANA, BEN, GM]) {
      const [first] = (await w.live(who)).body.characters
      expect(Object.keys(first).sort()).toEqual(['canEdit', 'characterId', ...(who === ANA ? ['gmSets'] : []), 'max', 'numbers', 'state', 'stats'])
      expect(first.stats).toEqual({ numbers: { attributes: bram.attributes }, totals: { Dodge: dodge, Will: bram.attributes.spirit, Speed: expect.any(Number), 'Spark Test': null } })
    }
  })

  it('can\'t change while a fight is under way, and can once it ends', async () => {
    const w = world()
    await w.fight(GM, START)
    const save = (over = {}) => w.call('PUT', `/games/${G1}`, GM, { name: 'Table', adventure: w.game.adventure, visibility: 'private', solo: false, listed: false, ...over })
    const refused = await save({ settings: { [setting.id]: other.id } })
    expect(refused.status, refused.text).toBe(409)
    expect(w.game.settings).toBeUndefined()
    // Anything else about the Game still saves, from a page that sends the settings back and from one that doesn't.
    expect((await save({ settings: { [setting.id]: setting.default } })).status).toBe(200)
    expect((await save()).status).toBe(200)
    await w.fight(GM, { do: 'end' })
    const changed = await save({ settings: { [setting.id]: other.id } })
    expect(changed.body.settings).toEqual({ [targets.id]: targets.default, [setting.id]: other.id })
  })

  it('lets one a fight doesn\'t run on change at any time, from then on (VTTER-333)', async () => {
    const w = world()
    await w.fight(GM, START)
    const save = (settings: object) => w.call('PUT', `/games/${G1}`, GM, { name: 'Table', adventure: w.game.adventure, visibility: 'private', solo: false, listed: false, settings })
    expect((await save({ [targets.id]: targets.targets[0] })).status).toBe(200)
    expect((await save({ [targets.id]: targets.targets[0], [setting.id]: other.id })).status).toBe(409)
    expect(w.game.settings).toEqual({ [setting.id]: setting.default, [targets.id]: targets.targets[0] })
  })
})

describe('the live table beside a fight', () => {
  it('takes a value set by hand into the fight, so the two agree', async () => {
    const w = world()
    await w.fight(GM, START)
    const rev = (await w.live(GM)).body.rev
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev, character: { id: ANA_CHARACTER, set: { grit: 5 } } })
    expect(r.status).toBe(200)
    const bram = r.body.fight.entities.find((e: { id: string }) => e.id === ANA_CHARACTER)
    expect(bram.values.find((v: { label: string }) => v.label === 'Grit').text).toMatch(/^5 \//)
  })
})

describe('putting a foe\'s value right (VTTER-89)', () => {
  const grit = { do: 'correct', entity: 'pocketwarden', property: 'grit', value: 7 }

  it('takes it from the GM alone, and tells no player the number', async () => {
    const w = world()
    await w.fight(GM, START)
    expect((await w.fight(ANA, grit)).status).toBe(403)
    const r = await w.fight(GM, grit)
    expect(r.status, r.text).toBe(200)
    expect(r.body.fight.correct).toContainEqual(expect.objectContaining({ entity: 'pocketwarden', property: 'grit', value: 7 }))
    const player = (await w.live(ANA)).body.fight
    expect(player.correct).toEqual([])
    expect(JSON.stringify(player.log)).not.toMatch(/Grit/)
    // Each player is sent the attacks of their own character only.
    expect([...new Set(player.attacks.map((x: { entity: string }) => x.entity))]).toEqual([ANA_CHARACTER])
    expect(w.logged.map(l => l.text).join()).not.toMatch(/Grit/)
  })

  it('refuses a number that is no whole number, one too high, and a value the game doesn\'t list', async () => {
    const w = world()
    await w.fight(GM, START)
    for (const over of [{ value: -1 }, { value: 1.5 }, { value: '7' }, { value: 9999 }, { property: 'defense' }, { property: '__proto__' }, { entity: 'nobody' }]) {
      expect((await w.fight(GM, { ...grit, ...over })).status).toBe(400)
    }
  })
})

describe('showing the table the GM\'s dice (VTTER-234)', () => {
  /** A fight whose newest line is a foe's roll, and that line's number. */
  const rolled = async () => {
    const w = world()
    await w.fight(GM, START)
    const fight = w.states.get(`${GM}/${G1}`)!.fight!
    fight.state.log.push({ kind: 'roll', entity: 'pocketwarden', dice: [13], sides: 20, add: 4, total: 17, against: 15, margin: 2 })
    return { w, n: fight.logStart + fight.state.log.length - 1 }
  }

  it('sends a player none of it until the GM shows it, then the dice without the target', async () => {
    const { w, n } = await rolled()
    expect((await w.live(GM)).body.fight.rolls.at(-1)).toMatchObject({ n, dice: [{ face: 13 }], secret: true })
    for (const who of [ANA, BEN]) expect((await w.live(who)).body.fight.rolls).toEqual([])
    const r = await w.fight(GM, { do: 'share', rolls: [n] })
    expect(r.status, r.text).toBe(200)
    for (const who of [ANA, BEN]) {
      const [seen] = (await w.live(who)).body.fight.rolls
      expect(seen).toEqual({ n, who: 'The Pocketwarden', label: '', sides: 20, dice: [{ face: 13, wave: 0 }], total: 17 })
    }
  })

  it('takes it from the GM alone, and only a list of rolls it can read', async () => {
    const { w, n } = await rolled()
    expect((await w.fight(ANA, { do: 'share', rolls: [n] })).status).toBe(403)
    expect((await w.fight(EVE, { do: 'share', rolls: [n] })).status).toBe(404)
    for (const rolls of [undefined, [], n, [-1], [1.5], ['1'], [n + 1], Array(41).fill(n)]) {
      expect((await w.fight(GM, { do: 'share', rolls })).status).toBe(400)
    }
    expect((await w.live(ANA)).body.fight.rolls).toEqual([])
  })
})

describe('the GM\'s chips in a fight (VTTER-281)', () => {
  const chips = (white = 0, red = 0, blue = 0) => ({ white, red, blue })
  const set = async (w: ReturnType<typeof world>, body: object) => {
    const rev = (await w.live(GM)).body.rev
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev, ...body })
    expect(r.status, r.text).toBe(200)
    return r
  }
  /** Plays on until a player\'s character is acting, and says who. */
  const untilCharacterActs = async (w: ReturnType<typeof world>) => {
    for (let i = 0; i < 200; i++) {
      const gm = (await w.live(GM)).body.fight
      if ([ANA_CHARACTER, BEN_CHARACTER].includes(gm.active) && !gm.waiting) return gm.active as string
      let moved = false
      for (const who of [GM, ANA, BEN]) {
        const move = nextMove((await w.live(who)).body.fight)
        if (!move) continue
        expect((await w.fight(who, move)).status).toBe(200)
        moved = true
        break
      }
      expect(moved).toBe(true)
    }
    throw new Error('No character ever acted')
  }

  it('shows everyone the same chips on the table as the fight pays with', async () => {
    const w = world()
    await set(w, { table: { dread: chips(1, 1) } })
    await w.fight(GM, START)
    const state = w.states.get(`${GM}/${G1}`)!
    expect(state.fight!.state.game).toMatchObject({ potWhite: 1, potRed: 1, potBlue: 0 })
    await set(w, { tokens: { action: 'potSpend', id: 'peril' } })
    expect(w.states.get(`${GM}/${G1}`)!.fight!.state.game).toMatchObject({ potWhite: 0, potRed: 1 })
    for (const who of [GM, ANA, BEN]) expect((await w.live(who)).body.table.dread).toEqual(chips(0, 1))
  })

  it('asks every other player before a crew all in, and allows it only once an adventure (VTTER-374)', async () => {
    const w = world(7)
    await w.fight(GM, START)
    const hero = await untilCharacterActs(w)
    const player = hero === ANA_CHARACTER ? ANA : BEN
    const hand = { white: 3, red: 0, blue: 0, mythic: 0 }
    for (const id of [ANA_CHARACTER, BEN_CHARACTER]) await set(w, { character: { id, set: { chips: hand } } })
    const act = { do: 'act', entity: hero, action: 'crew-all-in', target: 'pocketwarden' }
    const names = async (who: string) => (await w.live(who)).body.fight.can.actions.map((a: { action: string }) => a.action)
    const other = player === ANA ? BEN : ANA
    const held = async () => (await w.live(GM)).body.characters.map((c: { state: { chips: object } }) => c.state.chips)
    expect(await names(player)).toContain('crew-all-in')
    expect((await w.fight(other, act)).status).toBe(403)
    // Nothing is taken while they are asked, and one no drops it.
    const asked = await w.fight(player, act)
    expect(asked.status, asked.text).toBe(200)
    expect(asked.body.fight.waiting).toMatchObject({ kind: 'other', cancel: true })
    expect(await held()).toEqual([hand, hand])
    const theirs = (await w.live(other)).body.fight.waiting
    expect(theirs).toMatchObject({ kind: 'agree', cancel: false })
    expect(theirs.text).not.toContain('{')
    for (const who of [GM, player]) expect((await w.fight(who, { do: 'agree', yes: true })).status).toBe(403)
    const no = await w.fight(other, { do: 'agree', yes: false })
    expect(no.body.fight.waiting).toBeNull()
    expect(await held()).toEqual([hand, hand])
    expect(no.body.tokens.used ?? []).not.toContain('crewAllIn')
    await w.fight(player, act)
    const r = await w.fight(other, { do: 'agree', yes: true })
    expect(r.status, r.text).toBe(200)
    expect(r.body.tokens.used).toContain('crewAllIn')
    // The table's own button is spent with it.
    const rev = (await w.live(GM)).body.rev
    const again = await w.call('POST', `/games/${G1}/live`, GM, { rev, tokens: { action: 'crewAllIn', characterId: hero, result: 'won' } })
    expect(again.status).toBe(400)
  })

  it('plays on in a fight saved with Dread as a number', async () => {
    const w = world()
    await w.fight(GM, START)
    const key = `${GM}/${G1}`
    const saved = w.states.get(key)!
    const game = { ...saved.fight!.state.game, dread: 5, potWhite: 0, potRed: 0, potBlue: 0 } as Record<string, unknown>
    delete game.crewUsed
    w.states.set(key, { ...saved, table: { dread: 5 }, fight: { ...saved.fight!, state: { ...saved.fight!.state, game } } } as LiveState)
    expect((await w.live(ANA)).body.table.dread).toEqual(chips(0, 1, 1))
    const hand = (await w.live(ANA)).body.fight.can.draw[0]
    const r = await w.fight(ANA, { do: 'draw', hand })
    expect(r.status, r.text).toBe(200)
    expect(r.body.table.dread).toEqual(chips(0, 1, 1))
    expect(w.states.get(key)!.fight!.state.game).toMatchObject({ potWhite: 0, potRed: 1, potBlue: 1 })
    await untilCharacterActs(w)
  })
})

describe('what each member sees', () => {
  it('sends a player the foe\'s cards but for one up its sleeve (VTTER-360), and never its values, a target number or a Cognito id', async () => {
    const w = world()
    await w.fight(GM, START)
    for (const who of [GM, ANA, BEN]) {
      for (const hand of (await w.live(who)).body.fight.can.draw) await w.fight(who, { do: 'draw', hand })
    }
    const player = (await w.live(ANA)).body.fight
    const foeHand = player.hands.find((h: { side: string }) => h.side === player.sides[1])
    expect(foeHand.cards.length).toBeGreaterThan(0)
    expect(foeHand.cards.every((c: unknown) => typeof c === 'string')).toBe(true)
    expect(player.entities.find((e: { id: string }) => e.id === 'pocketwarden').values).toEqual([])
    expect(JSON.stringify(player.log)).not.toMatch(/against/)
    const gm = (await w.live(GM)).body.fight
    expect(gm.hands.find((h: { side: string }) => h.side === gm.sides[1]).cards).toEqual(foeHand.cards)
    // Up its sleeve, it is gone from everything a player is sent.
    const [card] = foeHand.cards
    expect((await w.fight(GM, { do: 'hold', hand: foeHand.key, card })).status).toBe(200)
    for (const who of [ANA, BEN]) {
      const sent = await w.live(who)
      expect(sent.text).not.toContain(`"${card}"`)
      expect(sent.body.fight.hands.find((h: { key: string }) => h.key === foeHand.key).sleeved).toEqual([null])
    }
    for (const who of [GM, ANA, BEN]) {
      const text = (await w.live(who)).text
      for (const sub of [GM, ANA, BEN, CAL, DEE]) expect(text).not.toContain(sub)
    }
  })

  it('never sends anyone a sleeved card but its holder, nor tells by a refusal which it is (VTTER-264)', async () => {
    const w = world()
    await w.fight(GM, START)
    const hands = () => w.states.get(`${GM}/${G1}`)!.fight!.state.cards!.hands
    for (const key of Object.keys(hands())) await w.fight(GM, { do: 'draw', hand: key })
    const foe = Object.keys(hands()).find(k => k !== ANA_CHARACTER && k !== BEN_CHARACTER)!
    // Two kings, so there is a combo to give away, and a foe's king up its own sleeve.
    const set = { [ANA_CHARACTER]: [['2:clubs'], ['K:spades']], [BEN_CHARACTER]: [['K:hearts'], []], [foe]: [['3:clubs'], ['K:clubs']] }
    for (const [key, [cards, sleeved]] of Object.entries(set)) Object.assign(hands()[key]!, { cards, sleeved })
    const sleeves = async (who: string) => {
      const { text, body } = await w.live(who)
      return { text, can: body.fight.can, of: Object.fromEntries(body.fight.hands.map((h: { key: string; sleeved: unknown }) => [h.key, h.sleeved])) }
    }
    const [ana, ben, gm] = [await sleeves(ANA), await sleeves(BEN), await sleeves(GM)]
    expect(ana.of).toEqual({ [ANA_CHARACTER]: ['K:spades'], [BEN_CHARACTER]: [], [foe]: [null] })
    expect(ben.of).toEqual({ [ANA_CHARACTER]: [null], [BEN_CHARACTER]: [], [foe]: [null] })
    expect(gm.of).toEqual({ [ANA_CHARACTER]: [null], [BEN_CHARACTER]: [], [foe]: ['K:clubs'] })
    for (const { text } of [ben, gm]) expect(text).not.toContain('K:spades')
    for (const { text } of [ana, ben]) expect(text).not.toContain('K:clubs')
    // The holder still has the combo and the interrupt it makes.
    expect(ana.can.combos).toHaveLength(1)
    expect(ana.can.play).toContainEqual({ hand: ANA_CHARACTER, card: 'K:spades', sleeved: true })

    const combo = (card: string) => ({ do: 'combo', cards: [{ hand: BEN_CHARACTER, card: 'K:hearts', member: BEN_CHARACTER }, { hand: ANA_CHARACTER, card, member: ANA_CHARACTER }] })
    const asks = (card: string) => [
      [BEN, combo(card)], [GM, combo(card)], [GM, { do: 'play', hand: ANA_CHARACTER, card }],
      [GM, { do: 'pass', hand: ANA_CHARACTER, card, to: BEN_CHARACTER }], [GM, { do: 'hold', hand: ANA_CHARACTER, card: '2:clubs', replace: card }],
    ] as const
    for (const [i, [who, ask]] of asks('K:spades').entries()) {
      const right = await w.fight(who, ask)
      const wrong = await w.fight(who, asks('K:diamonds')[i]![1])
      expect(right.status, right.text).toBe(403)
      expect([right.status, right.text]).toEqual([wrong.status, wrong.text])
    }
    // Nor may a player learn what a foe holds by naming it.
    const foes = (card: string) => ({ do: 'combo', cards: [{ hand: BEN_CHARACTER, card: 'K:hearts', member: BEN_CHARACTER }, { hand: foe, card, member: foe }] })
    for (const card of ['3:clubs', 'K:clubs', '4:clubs']) expect((await w.fight(BEN, foes(card))).status).toBe(403)
    // The GM still plays a card from the hand of a player who is away, and the holder plays the one up their sleeve.
    expect(gm.can.play).toContainEqual({ hand: BEN_CHARACTER, card: 'K:hearts', sleeved: false })
    const played = await w.fight(ANA, { do: 'play', hand: ANA_CHARACTER, card: 'K:spades' })
    expect(played.status, played.text).toBe(200)
  })

  it('lets a player draw only their own hand', async () => {
    const w = world()
    await w.fight(GM, START)
    expect((await w.fight(ANA, { do: 'draw', hand: BEN_CHARACTER })).status).toBe(403)
    expect((await w.fight(ANA, { do: 'draw', hand: ANA_CHARACTER })).status).toBe(200)
  })
})

describe('how a fight\'s rolls came out (VTTER-333)', () => {
  const setting = gameSettingsOf().find(s => s.targets.length)!
  type Card = { who: string; rolls: number[]; results?: { degree?: string; tone?: string; text?: string; target?: { name: string; value: number }; only?: string }[] }
  const cardsOf = async (w: ReturnType<typeof world>, who: string): Promise<Card[]> => (await w.live(who)).body.fight.cards
  /** Plays on until a roll with a result has landed since the one numbered `after`, and gives its number. */
  const untilRolled = async (w: ReturnType<typeof world>, after = -1): Promise<number> => {
    for (let i = 0; i < 300; i++) {
      const card = (await cardsOf(w, GM)).find(c => c.rolls[0] > after && c.results?.some(r => r.target))
      if (card) return card.rolls[0]
      for (const who of [GM, ANA, BEN]) {
        const move = nextMove((await w.live(who)).body.fight)
        if (!move) continue
        const r = await w.fight(who, move)
        expect(r.status, r.text).toBe(200)
        break
      }
    }
    throw new Error('Nothing was rolled')
  }
  const cardAt = async (w: ReturnType<typeof world>, who: string, n: number) => (await cardsOf(w, who)).find(c => c.rolls[0] === n)

  it('tells every player the word, and never the number while the setting is off', async () => {
    const w = world()
    await w.fight(GM, START)
    const n = await untilRolled(w)
    const gm = (await cardAt(w, GM, n))!
    expect(gm.results![0]).toMatchObject({ target: { name: expect.any(String), value: expect.any(Number) }, only: 'target' })
    for (const who of [ANA, BEN]) {
      const seen = (await cardAt(w, who, n))!
      expect(seen.results![0].degree).toBe(gm.results![0].degree)
      expect(JSON.stringify((await w.live(who)).body.fight.cards)).not.toMatch(/"(target|only|open|targetOpen)"/)
    }
    // The log has the same card, in place of a line of numbers.
    const logged = w.logged.filter(l => l.roll)
    expect(logged.length).toBeGreaterThan(0)
    const views = logged.map(l => toLogView(l, ANA, false).roll!)
    expect(views.some(v => v.results?.[0].degree)).toBe(true)
    expect(JSON.stringify(views)).not.toMatch(/"(target|only|open|targetOpen)"/)
  })

  it('sends the number once the setting is on, and never an earlier roll\'s', async () => {
    const w = world()
    await w.fight(GM, START)
    const early = await untilRolled(w)
    w.game.settings = { ...w.game.settings, [setting.id]: setting.targets[0] }
    const late = await untilRolled(w, early)
    expect((await cardAt(w, ANA, early))!.results![0].target).toBeUndefined()
    const gm = (await cardAt(w, GM, late))!.results![0]
    expect((await cardAt(w, ANA, late))!.results![0].target).toEqual(gm.target)
    expect(gm.only).toBeUndefined()
    // Off again, it stays known: it was read out at the table.
    w.game.settings = { ...w.game.settings, [setting.id]: setting.default }
    expect((await cardAt(w, ANA, late))!.results![0].target).toEqual(gm.target)
    const targets = w.logged.filter(l => l.roll).map(l => toLogView(l, ANA, false).roll!.results?.[0]?.target)
    expect(targets.filter(Boolean)).not.toHaveLength(0)
    expect(targets[0]).toBeUndefined()
  })

  it('keeps the card of a GM\'s own roll from players until the GM shows the table', async () => {
    const w = world()
    w.game.settings = { gmStyle: 'dice', [setting.id]: setting.targets[0] }
    await w.fight(GM, START)
    for (let i = 0; i < 300; i++) {
      if ((await cardsOf(w, GM)).some(c => c.who === 'The GM' && c.results)) break
      for (const who of [GM, ANA, BEN]) {
        const move = nextMove((await w.live(who)).body.fight)
        if (!move) continue
        expect((await w.fight(who, move)).status).toBe(200)
        break
      }
    }
    const card = (await cardsOf(w, GM)).find(c => c.who === 'The GM' && c.results)!
    expect(card.results![0].degree).toEqual(expect.any(String))
    const read = async (who: string) => (await cardAt(w, who, card.rolls[0]))?.results
    expect(await read(ANA)).toBeUndefined()
    const rolls = () => w.logged.filter(l => l.roll?.who === 'The GM')
    expect(rolls().length).toBeGreaterThan(0)
    expect(rolls().every(l => l.gmOnly)).toBe(true)
    const r = await w.fight(GM, { do: 'share', rolls: card.rolls })
    expect(r.status, r.text).toBe(200)
    expect((await read(ANA))![0].degree).toBe(card.results![0].degree)
    expect(rolls().filter(l => !l.gmOnly)).toHaveLength(1)
  })
})

describe('a whole fight across five devices', () => {
  it('runs the boss fight to its end, the players rolling their own dodges, the table in step all along', async () => {
    const w = world(21, { four: true })
    await w.fight(GM, START)
    // Sized for two and no longer Tough (VTTER-371), so the fight is over sooner.
    for (const action of ['size-down', 'size-down', 'use-counter']) expect((await w.fight(GM, { do: 'act', entity: 'pocketwarden', action })).status).toBe(200)
    let playerRolls = 0
    let refusedRoll = false
    const phases = new Set<string>()
    for (let i = 0; i < 3000; i++) {
      let moved = false
      for (const who of [GM, ANA, BEN, CAL, DEE]) {
        const view = (await w.live(who)).body.fight
        if (!view) break
        const move = nextMove(view) as { do: string } | undefined
        if (!move) continue
        if (move.do === 'roll') {
          playerRolls++
          // The other player can't roll it for them.
          if (!refusedRoll) {
            const other = who === ANA ? BEN : ANA
            expect((await w.fight(other, { do: 'roll' })).status).toBe(403)
            refusedRoll = true
          }
        }
        const r = await w.fight(who, move)
        expect(r.status, `${who} ${JSON.stringify(move)}: ${r.text}`).toBe(200)
        moved = true
        break
      }
      const gmView = (await w.live(GM)).body
      if (!gmView.fight) break
      // The round never waits for the GM but to offer a further turn.
      if (gmView.fight.can.endRound) expect(gmView.fight.can.extra).not.toEqual([])
      phases.add(gmView.fight.entities.find((e: { id: string }) => e.id === 'pocketwarden').values.find((v: { label: string }) => v.label === 'Phase').text)
      expect(moved, JSON.stringify(gmView.fight.can)).toBe(true)
      // Every character's Grit on the live table is the fight's.
      for (const c of gmView.characters) {
        const inFight = gmView.fight.entities.find((e: { id: string }) => e.id === c.characterId)
        expect(inFight.values.find((v: { label: string }) => v.label === 'Grit').text.split(' / ')[0]).toBe(String(c.state.grit))
      }
    }
    const end = (await w.live(GM)).body
    expect(end.fight).toBeNull()
    expect(end.ended.text).toBe('The characters win')
    // Everyone's page still gets the dice of the last blow.
    expect((await w.live(BEN)).body.ended.rolls.length).toBeGreaterThan(0)
    // The boss's second phase came at half Grit, run by the engine.
    expect([...phases]).toContain('2')
    expect(playerRolls).toBeGreaterThan(0)
    // A fight fits easily in one item.
    expect(JSON.stringify(w.states.get(`${GM}/${G1}`)).length).toBeLessThan(200_000)
    // The table log tells everyone what happened, and never a target number.
    expect(w.logged.length).toBeGreaterThan(5)
    expect(w.logged.map(l => l.text).join('\n')).not.toMatch(/against \d/)
    for (const l of w.logged) if (!l.gmOnly) expect(JSON.stringify(toLogView(l, ANA, false))).not.toMatch(/"target"/)

    expect(w.states.get(`${GM}/${G1}`)!.fight).toBeUndefined()
    // And the GM starts another straight away.
    expect((await w.fight(GM, START)).body.fight.round).toBe(1)
    expect((await w.live(ANA)).body).not.toHaveProperty('ended')
  }, 120_000)
})

describe('the pot', () => {
  it('puts what the pot gained on whoever lost those tokens, and takes what left it off whoever lost the most', () => {
    const gained = settlePot({ lost: {}, apart: 0 }, { white: 1, red: 0 }, 0, { a: { white: 2 }, b: { white: 1 } }, { a: { white: 2 }, b: { white: 0 } })
    expect(gained.lost).toEqual({ b: { white: 1 } })
    const taken = settlePot({ lost: { a: { white: 2 }, b: { white: 1 } }, apart: 0 }, { white: 1 }, 1, {}, { a: {}, b: {} })
    expect(taken.lost).toEqual({ a: { white: 0 }, b: { white: 1 } })
    expect(taken.apart).toBe(1)
  })
})

describe('dice thrown by hand (VTTER-301)', () => {
  it('waits for the player to throw, shows everyone the dice as they land, and reads no result from the page', async () => {
    const w = world()
    await w.fight(GM, START)
    let sent = { do: 'none' }
    // Ana's hand is drawn and played until her character may act.
    for (let i = 0; i < 40; i++) {
      const gm = (await w.live(GM)).body.fight
      const ana = (await w.live(ANA)).body.fight
      if (ana.waiting?.kind === 'throw') break
      const act = ana.can.actions.find((a: { action: string }) => a.action === 'attack')
      const [who, change] = gm.waiting?.kind === 'question' ? [GM, { do: 'answer', value: gm.waiting.options?.[0] ?? gm.waiting.min }]
        : gm.waiting?.kind === 'roll' ? [GM, { do: 'roll' }]
        : act ? [ANA, { do: 'act', entity: act.entity, action: act.action, target: act.targets[0], byHand: true }]
        : ana.can.begin.length ? [ANA, { do: 'begin', entity: ana.can.begin[0] }]
        : gm.can.draw.length ? [GM, { do: 'draw', hand: gm.can.draw[0] }]
        : gm.can.begin.length ? [GM, { do: 'begin', entity: gm.can.begin[0] }]
        : gm.can.play.length ? [GM, { do: 'play', hand: gm.can.play[0].hand, card: gm.can.play[0].card }]
        : gm.can.finish ? [GM, { do: 'finish' }]
        : gm.active ? [GM, { do: 'endTurn' }] : [GM, { do: 'endRound' }]
      sent = change as typeof sent
      const r = await w.fight(who as string, change)
      expect(r.status, `${JSON.stringify(change)}: ${r.text}`).toBe(200)
    }
    const waits = await w.live(ANA)
    expect(waits.body.fight.waiting, JSON.stringify(sent)).toMatchObject({ kind: 'throw', cancel: true })
    const before = waits.body.fight.rolls.length
    expect((await w.live(BEN)).body.fight.waiting).toMatchObject({ kind: 'other', cancel: false })
    expect((await w.live(GM)).body.fight.waiting).toMatchObject({ kind: 'other', roll: true })
    expect((await w.fight(BEN, { do: 'throw' })).status).toBe(403)
    const thrown = await w.fight(ANA, { do: 'throw', faces: [20] })
    expect(thrown.status, thrown.text).toBe(200)
    const mine = thrown.body.fight.rolls
    expect(mine.length).toBeGreaterThan(before)
    expect((await w.live(BEN)).body.fight.rolls).toEqual(mine)
    for (const who of [ANA, BEN, GM]) expect((await w.live(who)).text).not.toMatch(/sub-/)
  })
})
