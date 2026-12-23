// Rests, Supply, attitudes, allies and an adventure's counters at the live table (VTTER-232): who may change what, what each
// change does, and what a player is never sent. Numbers come from the GameSet and the adventure's own file.
import { beforeEach, describe, expect, it } from 'vitest'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import rules from '../../data/gamesets/emberreach/adventure.json'
import core from '../../data/core.json'
import { ANA, ANA_CHARACTER, anaMax, BEN, BEN_CHARACTER, EVE, G1, GM, world } from './live-world.ts'

type World = ReturnType<typeof world>
type Row = { characterId: string; state: Record<string, unknown> }
type Cast = { list: string; id: string; attitude: string; shown: boolean; willing: boolean; with: string[] }
const counter = pocketwarden.counters[0]
const ally = { list: 'enemies', id: 'grubbin' }
const label = (id: string) => rules.attitudes.options.find(o => o.id === id)!.label

let w: World
beforeEach(() => { w = world(); w.deps.live!.rng = () => 0.99 })
const read = async (who: string) => (await w.call('GET', `/games/${G1}/live`, who)).body
const change = async (who: string, body: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await read(GM)).rev, ...body })
const ok = async (who: string, body: object) => {
  const r = await change(who, body)
  expect(r.status, r.text).toBe(200)
  return r.body
}
const stateOf = (view: { characters: Row[] }, id = ANA_CHARACTER) => view.characters.find(c => c.characterId === id)!.state
const castOf = (view: { cast: Cast[] }, id: string) => view.cast.find(c => c.id === id)!
const set = (id: string, values: object) => ok(GM, { character: { id, set: values } })
const offer = async (id: string) => (await ok(GM, { rest: { do: 'offer', id } })).rest.n as number
const take = (who: string, n: number, characterId = ANA_CHARACTER) => change(who, { rest: { do: 'take', n, characterId } })

describe('a rest between scenes', () => {
  it('is offered by the GM, and gives back half of what the sheet holds', async () => {
    await set(ANA_CHARACTER, { grit: 1, ember: 0 })
    const n = await offer('short')
    const seat = (await read(ANA)).rest.seats.find((s: Row) => s.characterId === ANA_CHARACTER)
    expect(seat).toEqual({ characterId: ANA_CHARACTER, done: false, can: true })
    const r = await take(ANA, n)
    expect(r.status, r.text).toBe(200)
    expect(stateOf(r.body)).toMatchObject({ grit: Math.min(anaMax.grit!, 1 + Math.ceil(anaMax.grit! / 2)), ember: Math.ceil(anaMax.ember! / 2) })
    expect(r.body.rest.seats.find((s: Row) => s.characterId === ANA_CHARACTER)).toMatchObject({ done: true, can: false })
    expect(w.logLines().at(-2)).toMatch(/^Ash: Short rest\. Grit 1 to /)
    expect((await take(ANA, n)).status).toBe(400) // once each
  })

  it('moves the adventure\'s counter once, however many rest, and tells only the GM', async () => {
    const n = await offer('short')
    await take(ANA, n)
    await take(BEN, n, BEN_CHARACTER)
    expect((await read(GM)).counters[0]).toMatchObject({ id: counter.id, value: counter.rests.short, max: counter.max })
    const again = await offer('short')
    await take(ANA, again)
    const gm = await read(GM)
    expect(gm.counters[0].notes).toEqual([counter.notes[0]])
    for (const who of [ANA, BEN]) {
      const view = await w.call('GET', `/games/${G1}/live`, who)
      const log = await w.call('GET', `/games/${G1}/log`, who)
      expect(view.body.counters).toBeUndefined()
      for (const text of [view.text, log.text]) {
        expect(text).not.toContain(counter.label)
        expect(text).not.toContain(counter.notes[0].text)
      }
    }
    expect((await w.call('GET', `/games/${G1}/log`, GM)).text).toContain(counter.label)
  })

  it('rolls Supply with a night outdoors, and asks which Wound heals', async () => {
    await set(ANA_CHARACTER, { grit: 1, wounds: ['Might', 'Wits'], supplyDie: 'd8' })
    const n = await offer('long-outdoors')
    w.deps.live!.rng = () => 0 // a 1, which steps the die down
    const asked = await take(ANA, n)
    const ask = asked.body.rest.seats.find((s: Row) => s.characterId === ANA_CHARACTER).ask
    expect(ask.label).toBe('Which Wound heals?')
    expect(ask.options).toEqual(expect.arrayContaining(['might', 'wits']))
    expect(stateOf(asked.body).grit).toBe(1) // nothing until it is answered
    // Nobody else is shown the question.
    expect((await read(BEN)).rest.seats.find((s: Row) => s.characterId === ANA_CHARACTER)).toEqual({ characterId: ANA_CHARACTER, done: false, can: false })
    const r = await change(ANA, { rest: { do: 'answer', n, characterId: ANA_CHARACTER, value: 'wits' } })
    expect(r.status, r.text).toBe(200)
    expect(stateOf(r.body)).toMatchObject({ grit: anaMax.grit, ember: anaMax.ember, wounds: ['Might'], supplyDie: 'd6' })
    expect(r.body.throws.at(-1)).toMatchObject({ mine: true, label: rules.rolls[0].label })
  })

  it('can\'t be a night outdoors with no Supply left', async () => {
    await set(ANA_CHARACTER, { supplyDie: 'out' })
    const n = await offer('long-outdoors')
    expect((await read(ANA)).rest.seats.find((s: Row) => s.characterId === ANA_CHARACTER).can).toBe(false)
    expect((await take(ANA, n)).status).toBe(400)
    expect((await read(ANA)).rolls ?? []).toEqual([])
  })

  it('lets a player roll Supply for their own character alone', async () => {
    await set(ANA_CHARACTER, { supplyDie: 'd8' })
    w.deps.live!.rng = () => 0
    const roll = { rest: { do: 'roll', characterId: ANA_CHARACTER, action: rules.rolls[0].action } }
    expect((await change(BEN, roll)).status).toBe(403)
    expect(stateOf(await ok(ANA, roll)).supplyDie).toBe('d6')
    expect((await change(ANA, { rest: { ...roll.rest, action: 'crew-all-in' } })).status).toBe(400)
  })

  it('is the GM\'s to offer and close, and a player\'s only for their own character', async () => {
    for (const rest of [{ do: 'offer', id: 'short' }, { do: 'close' }]) expect((await change(ANA, { rest })).status).toBe(403)
    const n = await offer('short')
    expect((await take(BEN, n)).status).toBe(403)
    expect((await take(EVE, n)).status).toBe(404)
    expect((await take(GM, n)).status).toBe(200)
    expect((await ok(GM, { rest: { do: 'close' } })).rest).toBeUndefined()
    expect((await take(BEN, n, BEN_CHARACTER)).status).toBe(400)
  })

  it('ends when the GM moves on, and waits for a session', async () => {
    const n = await offer('short')
    expect((await ok(GM, { stage: { sceneId: 'cold-village' } })).rest).toBeUndefined()
    expect((await take(ANA, n)).status).toBe(400)
    const paused = world({ status: 'paused' })
    const r = await paused.call('POST', `/games/${G1}/live`, GM, { rev: 0, rest: { do: 'offer', id: 'short' } })
    expect(r.status).toBe(400)
    expect(r.text).toContain('Resume the session')
    expect(paused.states.size).toBe(0)
  })

  it('refuses a body that says what it gives back, or names no such rest', async () => {
    for (const rest of [{ do: 'offer', id: 'nap' }, { do: 'offer' }, { do: 'heal' }, { do: 'take', n: 1, characterId: 'x' }, { do: 'roll', characterId: ANA_CHARACTER, action: 'constructor' }]) {
      expect((await change(GM, { rest })).status).toBe(400)
    }
    const n = await offer('short')
    await set(ANA_CHARACTER, { grit: 1 })
    const r = await change(ANA, { rest: { do: 'take', n, characterId: ANA_CHARACTER, grit: 999 } })
    expect(stateOf(r.body).grit).toBeLessThanOrEqual(anaMax.grit!)
  })
})

describe('how an NPC feels', () => {
  const npc = { list: 'npcs', id: 'oswin' }

  it('starts where the adventure says, and a foe where the GameSet does', async () => {
    const view = await read(GM)
    expect(castOf(view, 'oswin')).toMatchObject({ attitude: 'wary', shown: false, with: [] })
    expect(castOf(view, ally.id).attitude).toBe(rules.attitudes.enemy)
  })

  it('changes during play, is kept with the Game, and tells only the GM', async () => {
    await ok(GM, { cast: { ...npc, attitude: 'friendly' } })
    expect(castOf(await read(GM), 'oswin').attitude).toBe('friendly')
    const said = `Oswin`
    expect(w.logLines().at(-1)).toContain(`${label('wary')} to ${label('friendly')}`)
    expect((await w.call('GET', `/games/${G1}/log`, ANA)).text).not.toContain(said)
  })

  it('reaches a player only for an NPC shown to them, once the GM reveals it', async () => {
    await ok(GM, { stage: { sceneId: 'cold-village' } })
    await ok(GM, { person: { id: 'oswin', shown: true } })
    const player = async () => (await w.call('GET', `/games/${G1}/live`, ANA))
    expect((await player()).body.people).toEqual([{ key: expect.any(String), name: expect.stringContaining('Oswin') }])
    await ok(GM, { cast: { ...npc, shown: true } })
    const seen = await player()
    expect(seen.body.people[0].attitude).toBe(label('wary'))
    expect(seen.body.cast).toBeUndefined()
    // Revealed but no longer in view: nothing of them is left.
    await ok(GM, { cast: { list: 'npcs', id: 'maren', shown: true } })
    expect((await player()).text).not.toContain('Maren')
    await ok(GM, { cast: { ...npc, shown: false } })
    expect((await player()).body.people[0]).not.toHaveProperty('attitude')
  })

  it('is the GM\'s alone to change, a step of the GameSet\'s, for someone in the adventure', async () => {
    for (const cast of [{ ...npc, attitude: 'friendly' }, { ...npc, shown: true }, { ...ally, ally: { characterId: ANA_CHARACTER, on: true } }]) {
      expect((await change(ANA, { cast })).status).toBe(403)
    }
    expect((await change(ANA, { counter: { id: counter.id, value: 1 } })).status).toBe(403)
    for (const cast of [{ ...npc, attitude: 'smitten' }, { ...npc }, { ...npc, attitude: 'wary', shown: true }, { list: 'npcs', id: 'nobody', attitude: 'wary' }, { list: 'stage', id: 'oswin', shown: true }]) {
      expect((await change(GM, { cast })).status).toBe(400)
    }
  })
})

describe('an ally', () => {
  const join = (characterId = ANA_CHARACTER, on = true) => change(GM, { cast: { ...ally, ally: { characterId, on } } })
  const friendly = () => ok(GM, { cast: { ...ally, attitude: rules.attitudes.allies.from.includes('#') ? core.allies.minAttitude : rules.attitudes.allies.from } })
  const fight = { fight: { do: 'start', foes: [{ id: 'grubbin', count: 2 }], setup: { gmStyle: 'storyteller' } } }
  const block = pocketwarden.enemies.find(e => e.id === ally.id)!
  type Entity = { id: string; name: string; side: string; inPlay: boolean }

  it('joins only once Friendly, one to a character, and everyone sees whose side they are on', async () => {
    expect((await join()).status).toBe(400)
    await friendly()
    expect((await join()).status).toBe(200)
    expect((await join()).status).toBe(400)
    expect((await join(BEN_CHARACTER)).status).toBe(200) // a stat block may stand for several
    expect((await read(ANA)).allies).toEqual([ANA_CHARACTER, BEN_CHARACTER].map(characterId => ({ name: block.name, characterId, fights: true })))
    await ok(GM, { cast: { list: 'npcs', id: 'maren', attitude: 'devoted' } })
    expect((await change(GM, { cast: { list: 'npcs', id: 'maren', ally: { characterId: ANA_CHARACTER, on: true } } })).status).toBe(400)
  })

  it('goes into the next fight on the characters\' side', async () => {
    await friendly()
    await join()
    const view = await ok(GM, fight)
    const mine = view.fight.entities.find((e: Entity) => e.name === `Ash's ${block.name}`)
    expect(mine.side).toBe(view.fight.sides[0])
    expect(view.fight.entities.filter((e: Entity) => e.side === view.fight.sides[1])).toHaveLength(2)
    expect(view.rest).toBeUndefined()
    expect((await change(GM, { rest: { do: 'offer', id: 'short' } })).status).toBe(400)
  })

  it('changes sides in the middle of a fight, and leaves if they turn cold', async () => {
    await ok(GM, fight)
    await friendly()
    const joined = await join()
    expect(joined.status, joined.text).toBe(200)
    const sides = (v: { fight: { entities: Entity[]; sides: string[] } }) => v.fight.sides.map(s => v.fight.entities.filter(e => e.side === s && e.inPlay).length)
    expect(sides(joined.body)).toEqual([3, 1])
    const left = await ok(GM, { cast: { ...ally, attitude: 'wary' } })
    expect(sides(left)[0]).toBe(2)
    expect(left.allies).toBeUndefined()
  })

  it('goes with the player who leaves the table', async () => {
    await friendly()
    await join(BEN_CHARACTER)
    expect((await w.call('DELETE', `/games/${G1}/members/${w.profiles[BEN].playerId}`, GM)).status).toBeLessThan(300)
    expect((await read(GM)).allies).toBeUndefined()
  })
})

describe('a counter', () => {
  it('is set by hand within its limits', async () => {
    expect((await ok(GM, { counter: { id: counter.id, value: counter.max } })).counters[0].notes).toHaveLength(counter.notes.length)
    for (const c of [{ id: counter.id, value: counter.max + 1 }, { id: counter.id, value: -1 }, { id: 'other', value: 1 }]) expect((await change(GM, { counter: c })).status).toBe(400)
  })
})

it('sends no member\'s account id in any of it', async () => {
  await ok(GM, { cast: { ...ally, attitude: 'devoted' } })
  await ok(GM, { cast: { ...ally, ally: { characterId: ANA_CHARACTER, on: true } } })
  await offer('short')
  for (const who of [GM, ANA, BEN]) {
    const text = (await w.call('GET', `/games/${G1}/live`, who)).text
    for (const sub of [GM, ANA, BEN]) expect(text).not.toContain(sub)
  }
})
