// The live table's routes (VTTER-87, ADR 0017). The numbered tests are the API tests the 2026-12-06 character live state
// decision lists; #10 and #11 (the write-back) are tested with the end route (VTTER-229). Starting, pausing, resuming and
// moving on are in play-routes.test.ts.
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { afterEach, describe, expect, it } from 'vitest'
import core from '../../data/core.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import roller from '../../data/gamesets/emberreach/roller.json'
import creation from '../../data/creation.json'
import { edgesAround } from '../../app/src/engine/hex.ts'
import { liveDefinition } from '../src/live-props.ts'
import { maximaOf, type LiveState } from '../src/live.ts'
import { gameSettingsOf } from '../src/game-settings.ts'
import { toLogView, type LogRecord } from '../src/table-log.ts'
import { rollerOf } from '../../app/src/engine/roller.ts'
import { registerTokensDefinition, tokensDefinition } from '../src/tokens.ts'
import { ANA, ANA_CHARACTER, anaMax, BEN, BEN_CHARACTER, character, EVE, G1, G2, GM, pile, SOCKET, world } from './live-world.ts'

/** The GM starts the next session, from a table that is paused. */
const resume = (w: ReturnType<typeof world>, rev: number, who = GM) => w.call('POST', `/games/${G1}/live/resume`, who, { rev })

describe('GET /games/:id/live', () => {
  it('shows each character at the table starting from its sheet at maximum, and no Dread before the first session', async () => {
    const w = world()
    const r = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(r.status).toBe(200)
    expect(r.body.rev).toBe(0)
    expect(r.body.table.dread).toEqual(pile())
    expect(r.body.canSetTable).toBe(false)
    const ash = r.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER)
    expect(ash).toMatchObject({ canEdit: true, max: { grit: anaMax.grit, chips: anaMax.chips }, state: { grit: anaMax.grit, ember: anaMax.ember, down: false } })
    expect(r.body.characters.find((h: { characterId: string }) => h.characterId === BEN_CHARACTER).canEdit).toBe(false)
    expect(w.states.size).toBe(0) // reading writes nothing
  })

  it('lets the GM edit every character and set Dread', async () => {
    const r = await world().call('GET', `/games/${G1}/live`, GM)
    expect(r.body.canSetTable).toBe(true)
    expect(r.body.characters.every((h: { canEdit: boolean }) => h.canEdit)).toBe(true)
  })

  it('lists the characters in the Game’s member order, however the pointers come back', async () => {
    const w = world()
    // BatchGetItem returns items in no particular order: hand them back reversed.
    const charactersOf = w.deps.games.charactersOf.bind(w.deps.games)
    w.deps.games.charactersOf = async (gameId, memberIds) => Object.fromEntries(Object.entries(await charactersOf(gameId, memberIds)).reverse())
    for (const who of [GM, ANA, BEN]) {
      const r = await w.call('GET', `/games/${G1}/live`, who)
      expect(r.body.characters.map((h: { characterId: string }) => h.characterId)).toEqual([ANA_CHARACTER, BEN_CHARACTER])
    }
  })

  it('holds a value to a new maximum when the owner changes the sheet mid-Game', async () => {
    const w = world()
    w.characters.set(`${ANA}/${ANA_CHARACTER}`, character(ANA, ANA_CHARACTER, 'Ash', 3))
    const high = maximaOf(character(ANA, ANA_CHARACTER, 'Ash', 3)).grit!
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: high } } })).status).toBe(200)
    w.characters.set(`${ANA}/${ANA_CHARACTER}`, character(ANA, ANA_CHARACTER, 'Ash', 1))
    const r = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(r.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state.grit).toBe(anaMax.grit)
  })
})

describe('POST /games/:id/live: who may change what (decision 2026-12-06)', () => {
  it('#1 a member setting another member’s character gets 403, and nothing changes', async () => {
    const w = world()
    const r = await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(r.status).toBe(403)
    expect(w.states.size).toBe(0)
    expect(w.nudges).toHaveLength(0)
  })

  it('#2 someone who isn’t a member gets 404 for every live route, the same as a Game that doesn’t exist', async () => {
    const w = world()
    for (const [m, p, b] of [
      ['GET', `/games/${G1}/live`, undefined],
      ['POST', `/games/${G1}/live`, { rev: 0, table: { dread: pile(1) } }],
      ['POST', `/games/${G1}/live/ticket`, undefined],
      ['GET', `/games/${G2}/live`, undefined],
    ] as const) {
      const r = await w.call(m, p, EVE, b)
      expect(r.status).toBe(404)
      expect(r.body.error).toBe('Game not found')
    }
    expect(w.tickets).toHaveLength(0)
  })

  it('#3 a removed member, whose pointer is gone, gets 404 even for their own former character', async () => {
    const w = world()
    w.pointers.delete(`${ANA}/${G1}`)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(404)
  })

  it('#4 only the GM sets Dread: a player gets 403', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, table: { dread: pile(9) } })).status).toBe(403)
    const ok = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(9) } })
    expect(ok.status).toBe(200)
    expect(ok.body).toMatchObject({ rev: 1, table: { dread: pile(9) } })
  })

  it('#5 an owner id, a sub or a GM flag in the body is ignored', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, table: { dread: pile(3) }, ownerId: GM, sub: GM, gm: true })).status).toBe(403)
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, ownerId: ANA, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(403)
  })

  it('#6 a request naming a result rather than a value is refused with 400', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { damage: 5 } } })).status).toBe(400)
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, action: 'deal 5 to Ash' })).status).toBe(400)
  })

  it('leaves the values the GameSet locks to the GM, and says which (VTTER-374)', async () => {
    const w = world()
    const locked = liveDefinition().character.filter(p => p.setBy === 'gm').map(p => p.id)
    expect(locked.length).toBeGreaterThan(0)
    const row = async (who: string) => (await w.call('GET', `/games/${G1}/live`, who)).body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER)
    expect((await row(ANA)).gmSets).toEqual(locked)
    for (const who of [GM, BEN]) expect(await row(who)).not.toHaveProperty('gmSets')
    for (const set of [{ grit: 2 }, { ember: 1 }, { wounds: ['Might'] }, { chips: { white: 2 } }, { conditions: ['prone'], grit: 2 }]) {
      expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set } })).status, JSON.stringify(set)).toBe(403)
    }
    expect(w.states.size).toBe(0)
  })

  it('#7 the owner sets their own character and the GM sets any, each recorded with who made it', async () => {
    const w = world()
    const own = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { deathFails: 2, stable: true } } })
    expect(own.status).toBe(200)
    expect(own.body.rev).toBe(1)
    expect(own.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state).toMatchObject({ deathFails: 2, stable: true })
    expect(own.body.lastChange).toMatchObject({ playerId: 'EMBER-BAAA2', what: 'Ash: Death roll failures, Stable changed' })
    const gm = await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, character: { id: BEN_CHARACTER, set: { down: true } } })
    expect(gm.status).toBe(200)
    expect(gm.body.lastChange.playerId).toBe('EMBER-AAAA2')
    expect(w.states.get(`${GM}/${G1}`)!.characters[ANA_CHARACTER].values.deathFails).toBe(2) // Ana's change is kept
  })

  it('#8 the same character in two Games has two states, and the character record is never written', async () => {
    const w = world()
    w.addGame(G2, [ANA])
    w.chosen.set(`${ANA}/${G2}`, ANA_CHARACTER)
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    const other = await w.call('GET', `/games/${G2}/live`, ANA)
    expect(other.body.characters[0].state.grit).toBe(anaMax.grit)
    expect(w.characterSaves()).toBe(0)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.grit).toBe(character(ANA, ANA_CHARACTER, 'Ash').grit)
  })

  it('#9 a change sent from an older number gets 409 with the fresh state, and nothing is written', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(5) } })
    const stale = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(stale.status).toBe(409)
    expect(stale.body.live).toMatchObject({ rev: 1, table: { dread: pile(5) } })
    expect(w.states.get(`${GM}/${G1}`)!.characters[ANA_CHARACTER].values.grit).toBe(anaMax.grit)
  })

  it('#9 a change that loses a race between its read and its write also gets 409', async () => {
    const w = world()
    w.race()
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(5) } })
    expect(r.status).toBe(409)
    expect(r.body.live.table.dread).toEqual(pile(0, 0, 3))
    expect(w.nudges).toHaveLength(0)
  })

  it('#12 no response from these routes carries a Cognito id', async () => {
    const w = world()
    const texts = [
      (await w.call('GET', `/games/${G1}/live`, GM)).text,
      (await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).text,
      (await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, table: { dread: pile(1) } })).text,
      (await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(1) } })).text,
      (await w.call('POST', `/games/${G1}/live/ticket`, BEN)).text,
    ]
    for (const t of texts) for (const sub of [GM, ANA, BEN]) expect(t).not.toContain(sub)
  })
})

describe('a copied character id', () => {
  it('refuses picking a character whose id another member already brought', async () => {
    const w = world()
    w.characters.set(`${BEN}/${ANA_CHARACTER}`, character(BEN, ANA_CHARACTER, 'Copy'))
    const r = await w.call('PUT', `/games/${G1}/character`, BEN, { characterId: ANA_CHARACTER })
    expect(r.status).toBe(409)
    expect(w.chosen.get(`${BEN}/${G1}`)).toBe(BEN_CHARACTER)
  })

  it('leaves a character id two members hold out for both, so neither reaches the other’s state', async () => {
    const w = world()
    w.characters.set(`${BEN}/${ANA_CHARACTER}`, character(BEN, ANA_CHARACTER, 'Copy'))
    w.chosen.set(`${BEN}/${G1}`, ANA_CHARACTER) // a pointer written before the check
    const view = await w.call('GET', `/games/${G1}/live`, BEN)
    expect(view.body.characters).toEqual([])
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(404)
  })
})

describe('POST /games/:id/live: limits', () => {
  it('refuses a character who isn’t at the table, Grit above the maximum and chips above the cap', async () => {
    const w = world()
    const other = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: other, set: { grit: 1 } } })).status).toBe(404)
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: anaMax.grit! + 1 } } })).status).toBe(400)
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { chips: { white: anaMax.chips! + 1 } } } })).status).toBe(400)
  })

  it('allows only as many Mythic chips across the table as exist', async () => {
    const w = world()
    const total = tokens.apart.tableTotal
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { chips: { mythic: total } } } })).status).toBe(200)
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, character: { id: BEN_CHARACTER, set: { chips: { mythic: 1 } } } })
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/Mythic/)
  })
})

describe('nudges and tickets', () => {
  it('nudges every member after a change with only the new number, never the state', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(4) } })
    expect(w.nudges).toEqual([{ gameId: G1, memberIds: [GM, ANA, BEN], message: { type: 'changed', rev: 1 } }])
  })

  it('nudges the table to reload the Game when a member picks a character', async () => {
    const w = world()
    await w.call('PUT', `/games/${G1}/character`, ANA, { characterId: ANA_CHARACTER })
    expect(w.nudges.at(-1)).toEqual({ gameId: G1, memberIds: [GM, ANA, BEN], message: { type: 'roster' } })
  })

  it('keeps the change when a nudge fails', async () => {
    const w = world()
    w.deps.live!.nudge = async () => { throw new Error('socket API down') }
    const error = console.error
    console.error = () => {}
    try {
      expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(4) } })).status).toBe(200)
    } finally {
      console.error = error
    }
    expect(w.states.get(`${GM}/${G1}`)!.table.dread).toEqual(pile(4))
  })

  it('gives a member a ticket for their own Game, with the socket address', async () => {
    const w = world()
    const r = await w.call('POST', `/games/${G1}/live/ticket`, ANA)
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ ticket: 'f'.repeat(32), url: SOCKET, expiresIn: 30 })
    expect(w.tickets).toEqual([{ memberId: ANA, gameId: G1 }])
    expect((await w.call('GET', `/games/${G1}/live/ticket`, ANA)).status).toBe(405)
  })

  it('answers 503 for a ticket where there is no socket, so the page falls back to re-reading', async () => {
    const r = await world({ socketUrl: null }).call('POST', `/games/${G1}/live/ticket`, ANA)
    expect(r.status).toBe(503)
  })

  it('answers 503 for every live route when the live table is not wired up', async () => {
    const w = world()
    delete w.deps.live
    expect((await w.call('GET', `/games/${G1}/live`, ANA)).status).toBe(503)
  })

  it('refuses any other path under live', async () => {
    expect((await world().call('GET', `/games/${G1}/live/other`, ANA)).status).toBe(404)
  })
})

describe('the rest of a character’s live state (VTTER-229)', () => {
  it('starts with no conditions, the Oath unspent, no Oathbreaks and in play', async () => {
    const r = await world().call('GET', `/games/${G1}/live`, ANA)
    expect(r.body.characters[0].state).toMatchObject({ conditions: [], oathSpent: false, oathbreaks: 0, leftPlay: null })
  })

  it('lets the owner set conditions, a spent Oath, Oathbreaks and leaving play, and another player can’t', async () => {
    const w = world()
    const set = { conditions: [core.conditions[0]], oathSpent: true, oathbreaks: core.oathbreaks.max, leftPlay: 'died' }
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, character: { id: ANA_CHARACTER, set } })).status).toBe(403)
    const r = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set } })
    expect(r.status).toBe(200)
    expect(r.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state).toMatchObject(set)
  })

  it('never sends the member id or the starting values it keeps for the write-back', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(w.states.get(`${GM}/${G1}`)!.characters[ANA_CHARACTER]).toMatchObject({ memberId: ANA, start: { wounds: [] } })
    for (const who of [GM, ANA, BEN]) {
      const r = await w.call('GET', `/games/${G1}/live`, who)
      for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
      expect(r.text).not.toContain('"start"')
      expect(r.text).not.toContain('memberId')
    }
  })

  it('refuses a request that tries to set the member id or the starting values', async () => {
    const w = world()
    for (const set of [{ memberId: BEN }, { start: { wounds: [], supplyDie: 'd8' } }]) {
      expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set } })).status).toBe(400)
    }
  })
})

describe('POST /games/:id/live/end: the write-back (decision 2026-12-06, point 7)', () => {
  async function wounded(w: ReturnType<typeof world>) {
    // Ash takes a Might Wound and spends a Supply step; Bryn is lost to chaos.
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { wounds: ['Might'], supplyDie: 'd6', grit: 0, conditions: ['prone'] } } })
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, character: { id: BEN_CHARACTER, set: { leftPlay: 'lost-to-chaos' } } })
  }

  it('writes each character’s Wounds, Supply and leaving play to its record as changes, and starts the table fresh', async () => {
    const w = world()
    await wounded(w)
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(r.status).toBe(200)
    expect(r.body.characters).toEqual([
      { characterId: ANA_CHARACTER, name: 'Ash', changes: [{ property: 'wounds', gained: 1, lost: 0 }, { property: 'supplyDie', steps: 1 }] },
      { characterId: BEN_CHARACTER, name: 'Bryn', changes: [{ property: 'leftPlay', leftPlay: 'lost-to-chaos' }] },
    ])
    const ash = w.characters.get(`${ANA}/${ANA_CHARACTER}`)!
    expect(ash.wounds).toEqual(['Might'])
    expect(ash.supplyDie).toBe('d6')
    expect(ash.lastWriteBack).toMatchObject({ game: G1, changes: [{ property: 'wounds', gained: 1 }, { property: 'supplyDie', steps: 1 }] })
    expect(w.characters.get(`${BEN}/${BEN_CHARACTER}`)!.leftPlay).toMatchObject({ cause: 'lost-to-chaos' })
    // The table starts again from the sheets: Grit back to its maximum, conditions gone, the Wound carried on the sheet.
    expect(r.body.live.rev).toBe(3)
    expect(r.body.live.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state)
      .toMatchObject({ grit: anaMax.grit, conditions: [], wounds: ['Might'] })
    expect(w.nudges.map(n => n.message)).toContainEqual({ type: 'changed', rev: 3 })
    expect(w.characterSaves()).toBe(0)
  })

  it('applies the changes to the record as it is now, so a Wound from another Game stays (#8)', async () => {
    const w = world()
    await wounded(w)
    // Meanwhile, in another Game, Ash took a Wits Wound: it's on the record now.
    w.characters.set(`${ANA}/${ANA_CHARACTER}`, { ...w.characters.get(`${ANA}/${ANA_CHARACTER}`)!, wounds: ['Wits'] })
    await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.wounds).toEqual(['Wits', 'Might'])
  })

  it('#10 a player who isn’t the GM gets 403, and nothing is written back', async () => {
    const w = world()
    await wounded(w)
    const r = await w.call('POST', `/games/${G1}/live/end`, ANA, { rev: 2 })
    expect(r.status).toBe(403)
    expect(w.writeBacks).toHaveLength(0)
    expect(w.states.get(`${GM}/${G1}`)!.rev).toBe(2)
  })

  it('someone who isn’t a member gets the same 404 as for a Game that doesn’t exist', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live/end`, EVE, { rev: 0 })).status).toBe(404)
    expect(w.writeBacks).toHaveLength(0)
  })

  it('#11 ending twice changes nothing the second time', async () => {
    const w = world()
    await wounded(w)
    await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    const after = structuredClone(w.characters.get(`${ANA}/${ANA_CHARACTER}`))
    const again = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 3 })
    expect([again.status, again.body.error]).toEqual([400, 'The adventure is over.'])
    expect(w.writeBacks).toHaveLength(2)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)).toEqual(after)
  })

  it('a write-back repeated for the same run (an end retried after the table reset was lost) changes nothing', async () => {
    const w = world()
    await wounded(w)
    const before = structuredClone(w.states.get(`${GM}/${G1}`)!)
    await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    const after = structuredClone(w.characters.get(`${ANA}/${ANA_CHARACTER}`))
    // As if the reset after the write-backs never landed: the same run, the same characters, ended again.
    w.states.set(`${GM}/${G1}`, { ...before, rev: 3 })
    const again = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 3 })
    expect(again.status).toBe(200)
    expect(again.body.characters).toEqual([])
    expect(w.writeBacks).toHaveLength(2)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)).toEqual(after)
  })

  it('a lost race after the write-backs is a 409, and what was written stays written once', async () => {
    const w = world()
    await wounded(w)
    w.race()
    expect((await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })).status).toBe(409)
    expect(w.writeBacks).toHaveLength(2)
  })

  it('writes nothing for a character whose adventure changed nothing on the sheet', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1, conditions: ['prone'] } } })
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 1 })
    expect(r.body.characters).toEqual([])
    expect(w.writeBacks).toHaveLength(0)
  })

  it('#9 an end sent from an older number gets 409, and nothing is written', async () => {
    const w = world()
    await wounded(w)
    expect((await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 1 })).status).toBe(409)
    expect(w.writeBacks).toHaveLength(0)
  })

  it('refuses an end with no change number', async () => {
    expect((await world().call('POST', `/games/${G1}/live/end`, GM, {})).status).toBe(400)
  })

  it('writes back a character swapped out mid-adventure too, from the member who brought it', async () => {
    const w = world()
    await wounded(w)
    w.chosen.delete(`${ANA}/${G1}`) // Ana withdrew Ash; the Game keeps Ash's state
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(r.body.characters.map((h: { characterId: string }) => h.characterId)).toContain(ANA_CHARACTER)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.wounds).toEqual(['Might'])
  })

  it('skips a character deleted mid-Game: it takes its state with it', async () => {
    const w = world()
    await wounded(w)
    w.characters.delete(`${BEN}/${BEN_CHARACTER}`)
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(r.status).toBe(200)
    expect(r.body.characters.map((h: { characterId: string }) => h.characterId)).toEqual([ANA_CHARACTER])
  })

  it('#12 carries no Cognito id in the response', async () => {
    const w = world()
    await wounded(w)
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
  })
})

describe('leaving or being removed writes the character back (decision 2026-12-06, point 7)', () => {
  it('writes back a player who leaves, and drops their character from the table', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { wounds: ['Grace'] } } })
    const r = await w.call('DELETE', `/games/${G1}/members/${w.profiles[ANA].playerId}`, ANA)
    expect(r.status).toBe(204)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.wounds).toEqual(['Grace'])
    expect(Object.keys(w.states.get(`${GM}/${G1}`)!.characters)).toEqual([BEN_CHARACTER])
    expect(w.writeBacks.map(x => x.characterId)).toEqual([ANA_CHARACTER])
  })

  it('writes back a player the GM removes, and nobody else', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: BEN_CHARACTER, set: { supplyDie: 'd4' } } })
    await w.call('DELETE', `/games/${G1}/members/${w.profiles[BEN].playerId}`, GM)
    expect(w.characters.get(`${BEN}/${BEN_CHARACTER}`)!.supplyDie).toBe('d4')
    expect(w.writeBacks.map(x => x.characterId)).toEqual([BEN_CHARACTER])
  })

  it('writes nothing when nothing has happened at the table yet', async () => {
    const w = world()
    expect((await w.call('DELETE', `/games/${G1}/members/${w.profiles[ANA].playerId}`, ANA)).status).toBe(204)
    expect(w.writeBacks).toHaveLength(0)
  })
})

describe('POST /games/:id/live: tokens (VTTER-217)', () => {
  const stateOf = (body: { characters: { characterId: string; state: { chips: Record<string, number> } }[] }, id: string) =>
    body.characters.find(h => h.characterId === id)!.state.chips
  const post = (w: ReturnType<typeof world>, who: string, rev: number, tokens: object) => w.call('POST', `/games/${G1}/live`, who, { rev, tokens })

  /** What the GM draws for the two characters at this table. */
  const gmDraw = 2 * tokens.potRules.draw.each

  it('draws for the whole table at a session start, by the GM only', async () => {
    const w = world({ status: 'paused' })
    w.deps.live!.rng = () => 0
    expect((await resume(w, 0, ANA)).status).toBe(403)
    const r = await resume(w, 0)
    expect(r.status).toBe(200)
    expect(stateOf(r.body, ANA_CHARACTER).white).toBe(tokens.sessionDraw)
    expect(r.body.tokens.bag.white).toBe(tokens.bag.white - 2 * tokens.sessionDraw - gmDraw)
    // The GM draws for each of the two characters, and everyone sees it (VTTER-281).
    expect(r.body.table.dread).toEqual(pile(gmDraw))
    expect((await w.call('GET', `/games/${G1}/live`, ANA)).body.table.dread).toEqual(pile(gmDraw))
    for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
  })

  it('keeps what the pot holds through a change that has nothing to do with it', async () => {
    const w = world()
    const chips = { white: 1, red: 0, blue: 0, mythic: 1 }
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { chips } } })
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, tokens: { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' } })
    const lost = await w.call('POST', `/games/${G1}/live`, GM, { rev: 2, tokens: { action: 'bet', characterId: ANA_CHARACTER, colour: 'mythic', result: 'lost' } })
    const later = await w.call('POST', `/games/${G1}/live`, GM, { rev: 3, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(later.status).toBe(200)
    expect(later.body.tokens).toEqual(lost.body.tokens)
    expect(later.body.tokens.apart).toBe(1)
  })

  it('takes the GM’s word for a lost bet, never a player’s, and shows the pot by colour', async () => {
    const w = world({ status: 'paused' })
    w.deps.live!.rng = () => 0
    await resume(w, 0)
    for (const who of [ANA, BEN]) expect((await post(w, who, 1, { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' })).status).toBe(403)
    const r = await post(w, GM, 1, { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' })
    expect(r.status).toBe(200)
    expect(r.body.table.dread).toEqual(pile(gmDraw + 1))
    expect(r.body.lastChange.what).toBe('Ash: Gamble (white) lost to Dread')
  })

  it('refuses a player who gives themselves a chip, or says how a gamble or an all in went (VTTER-374)', async () => {
    const w = world()
    for (const action of [
      { action: 'gain', characterId: ANA_CHARACTER, id: 'draw' }, { action: 'spend', characterId: ANA_CHARACTER, id: 'heal' },
      { action: 'menu', characterId: ANA_CHARACTER, id: 'legend' }, { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'won' },
      { action: 'allIn', characterId: ANA_CHARACTER, result: 'won' },
    ]) expect((await post(w, ANA, 0, action)).status, action.action).toBe(403)
    expect(w.states.size).toBe(0)
    expect((await post(w, GM, 0, { action: 'gain', characterId: ANA_CHARACTER, id: 'draw' })).status).toBe(200)
  })

  it('does what a chip buys as it is spent, and says why one can’t be (VTTER-374)', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1, wounds: ['Might'], chips: { white: 1, red: 1, blue: 0, mythic: 0 } } } })
    const use = (who: string, rev: number, id: string, from = 'spend') => post(w, who, rev, { action: 'use', characterId: ANA_CHARACTER, from, id })
    const seen = (await w.call('GET', `/games/${G1}/live`, ANA)).body
    expect(seen.tokens.menu.characterId).toBe(ANA_CHARACTER)
    const { why } = seen.tokens.menu
    expect(why).not.toHaveProperty('spend:heal')
    expect(why).toMatchObject({ 'spend:plunder': 'Pick it as you roll', 'spend:clean': 'You are asked as the roll lands', 'spend:ember': 'It takes a blue or better', 'menu:legend': 'You have no mythic to use', allIn: 'Only on your turn in a fight' })
    // Nobody else learns what they may do, the GM included.
    for (const who of [BEN, GM]) expect((await w.call('GET', `/games/${G1}/live`, who)).body.tokens.menu?.characterId).not.toBe(ANA_CHARACTER)
    expect((await use(BEN, 1, 'heal')).status).toBe(403)
    const refused = await use(ANA, 1, 'plunder')
    expect([refused.status, refused.body.error]).toEqual([400, 'Pick it as you roll'])
    expect((await use(ANA, 1, 'nothing')).status).toBe(400)
    const healed = await use(ANA, 1, 'heal')
    expect(healed.status, healed.text).toBe(200)
    const state = (body: { characters: { characterId: string; state: Record<string, unknown> }[] }) => body.characters.find(c => c.characterId === ANA_CHARACTER)!.state
    expect(state(healed.body)).toMatchObject({ wounds: [], chips: { white: 0, red: 1 } })
    const rested = await use(ANA, 2, 'recover')
    expect(rested.status, rested.text).toBe(200)
    expect(state(rested.body).grit).toBeGreaterThan(1)
    expect(state(rested.body).chips).toMatchObject({ white: 0, red: 0 })
    // Its die lands on every stage.
    expect(rested.body.throws.at(-1).rolls).toHaveLength(1)
    const none = await use(ANA, 3, 'heal')
    expect(none.status).toBe(400)
  })

  it('asks which of two different Wounds a chip heals, and never where it makes no odds (VTTER-374)', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { wounds: ['Might', 'Lore'], chips: { white: 1, red: 1, blue: 0, mythic: 0 } } } })
    const { ways } = (await w.call('GET', `/games/${G1}/live`, ANA)).body.tokens.menu
    // Two of two heals both, whichever comes first.
    expect(ways).toEqual({ 'spend:heal': [['might'], ['lore']] })
    const use = (rev: number, id: string, answers?: unknown) => post(w, ANA, rev, { action: 'use', characterId: ANA_CHARACTER, from: 'spend', id, ...(answers ? { answers } : {}) })
    for (const answers of [undefined, ['grace'], 'lore', [{}]]) expect((await use(1, 'heal', answers)).status, String(answers)).toBe(400)
    const one = await use(1, 'heal', ['lore'])
    expect(one.status, one.text).toBe(200)
    expect(one.body.characters.find((c: { characterId: string }) => c.characterId === ANA_CHARACTER).state.wounds).toEqual(['Might'])
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 2, character: { id: ANA_CHARACTER, set: { wounds: ['Might', 'Lore'] } } })
    const both = await use(3, 'heal-two')
    expect(both.status, both.text).toBe(200)
    expect(both.body.characters.find((c: { characterId: string }) => c.characterId === ANA_CHARACTER).state).toMatchObject({ wounds: [], chips: { white: 0, red: 0 } })
  })

  it('keeps every move of the GM’s chips from a player, who still sees them (VTTER-281)', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(2, 1) } })
    for (const action of [
      { action: 'award' }, { action: 'award', characterId: ANA_CHARACTER }, { action: 'potGain', id: 'draw' },
      { action: 'potSpend', id: tokens.potRules.spend.items[0]!.id }, { action: 'crewAllIn', characterId: ANA_CHARACTER, result: 'won' },
      { action: 'gamble', colour: 'white', result: 'missed', characterId: ANA_CHARACTER }, { action: 'loot' },
    ]) expect((await post(w, ANA, 1, action)).status, action.action).toBe(403)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 1, table: { dread: pile() } })).status).toBe(403)
    const seen = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(seen.body).toMatchObject({ rev: 1, canSetTable: false, table: { dread: pile(2, 1) } })
  })

  it('awards, spends and gains by the GM, and refuses a price with no chip for it', async () => {
    const w = world()
    w.deps.live!.rng = () => 0
    const red = tokens.potRules.spend.items.find(i => i.colour === 'red')!.id
    expect((await post(w, GM, 0, { action: 'award' })).body.table.dread).toEqual(pile(1))
    const given = await post(w, GM, 1, { action: 'award', characterId: BEN_CHARACTER })
    expect(stateOf(given.body, BEN_CHARACTER).white).toBe(1)
    const refused = await post(w, GM, 2, { action: 'potSpend', id: red })
    expect([refused.status, refused.body.error]).toEqual([400, 'Dread has no red or better'])
    expect((await post(w, GM, 2, { action: 'potGain', id: 'draw' })).body.table.dread).toEqual(pile(2))
    const white = tokens.potRules.spend.items.find(i => i.colour === 'white')!.id
    expect((await post(w, GM, 3, { action: 'potSpend', id: white })).body.table.dread).toEqual(pile(1))
  })

  it('has the crew go all in once an adventure, and draws and allows it again in the next', async () => {
    const w = world({ status: 'paused' })
    w.deps.live!.rng = () => 0
    const crew = { action: 'crewAllIn', characterId: ANA_CHARACTER, result: 'lost' }
    expect((await post(w, GM, 0, crew)).status).toBe(400)
    await resume(w, 0)
    // A session's draw alone is too few: they hold what they have won since.
    expect((await post(w, GM, 1, crew)).status).toBe(400)
    const { min } = tokens.crewAllIn
    for (const [i, id] of [ANA_CHARACTER, BEN_CHARACTER].entries()) await w.call('POST', `/games/${G1}/live`, GM, { rev: 1 + i, character: { id, set: { chips: { white: min } } } })
    const lost = await post(w, GM, 3, crew)
    expect(lost.body.table.dread).toEqual(pile(gmDraw + 2 * min))
    expect(lost.body.tokens.used).toEqual(['draw', 'crewAllIn'])
    // A second session draws for the players only.
    await w.call('POST', `/games/${G1}/live/pause`, GM, { rev: 4 })
    const again = await resume(w, 5)
    expect(again.body.table.dread).toEqual(lost.body.table.dread)
    expect((await post(w, GM, 6, crew)).status).toBe(400)
    // The end sends the GM's chips back to the bag.
    const end = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 6 })
    expect(end.body.live.table.dread).toEqual(pile())
    expect(end.body.live.tokens.used ?? []).toEqual([])
    await w.call('POST', `/games/${G1}/live/next`, GM, { rev: 7, adventure: { source: 'builtin', id: 'pocketwarden' } })
    const next = await w.call('POST', `/games/${G1}/live/start`, GM, { rev: 8 })
    expect(next.body.table.dread).toEqual(pile(gmDraw))
  })

  it('holds the GM’s own correction to what the bag has', async () => {
    const w = world()
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(0, 0, tokens.bag.blue + 1) } })
    expect([r.status, r.body.error]).toEqual([400, `The bag has only ${tokens.bag.blue} blue for Dread`])
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: 5 } })).status).toBe(400)
  })

  it('reads a Game saved with Dread as a number, already drawn, and keeps it as chips from the next change', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    const key = `${GM}/${G1}`
    const saved = w.states.get(key)!
    w.states.set(key, { ...saved, table: { dread: 5 }, pot: { lost: { [ANA_CHARACTER]: { red: 1 } }, apart: 1 }, play: { ...saved.play!, status: 'paused' } } as LiveState)
    const seen = await w.call('GET', `/games/${G1}/live`, BEN)
    expect(seen.body).toMatchObject({ table: { dread: pile(0, 1, 1) }, tokens: { apart: 1, used: ['draw'] } })
    const r = await resume(w, 1)
    expect(r.status).toBe(200)
    expect(r.body.table.dread).toEqual(pile(0, 1, 1))
    expect(w.states.get(key)!.table.dread).toEqual(pile(0, 1, 1))
  })

  it('refuses what can’t be done with 400, a stranger with 404 and a stale number with 409', async () => {
    const w = world()
    expect((await post(w, GM, 0, { action: 'allIn', characterId: ANA_CHARACTER, result: 'won' })).status).toBe(400)
    expect((await post(w, EVE, 0, { action: 'loot' })).status).toBe(404)
    expect((await post(w, GM, 7, { action: 'loot' })).status).toBe(409)
    // A session starts only by starting the adventure or resuming it, so nobody can draw twice.
    expect((await post(w, GM, 0, { action: 'session' })).status).toBe(400)
    expect(w.states.size).toBe(0)
  })
})

describe('a token for something that happens to a character (VTTER-185)', () => {
  const set = (w: ReturnType<typeof world>, rev: number, values: object) =>
    w.call('POST', `/games/${G1}/live`, GM, { rev, character: { id: ANA_CHARACTER, set: values } })
  const chips = (body: { characters: { characterId: string; state: { chips: Record<string, number> } }[] }) =>
    body.characters.find(h => h.characterId === ANA_CHARACTER)!.state.chips
  // Emberreach gives none since VTTER-369. Another GameSet may, so the rule is one of the test's own.
  const rule = { property: 'wounds', colour: 'white' as const, label: 'Hurt' }
  const own = tokensDefinition()!
  afterEach(() => { registerTokensDefinition(own) })
  const giving = () => { registerTokensDefinition({ ...own, onGain: [rule] }) }

  it('gives nothing for a Wound in Emberreach', async () => {
    const w = world()
    const r = await set(w, 0, { wounds: ['', 'Might'] })
    expect(Object.values(chips(r.body)).every(n => n === 0)).toBe(true)
    expect(w.logLines()).toEqual(['Ash took a Wound'])
  })

  it('gives one token of the GameSet’s colour for each Wound taken, a blank one included, and logs it', async () => {
    giving()
    const w = world()
    const r = await set(w, 0, { wounds: ['', 'Might'] })
    expect(chips(r.body)[rule.colour]).toBe(2)
    expect(w.logLines()).toEqual(['Ash took a Wound', 'Ash: Hurt', 'Ash: Hurt'])
    // Filling in the blank is no new Wound, and healing takes nothing back.
    expect(chips((await set(w, 1, { wounds: ['Grace', 'Might'] })).body)[rule.colour]).toBe(2)
    expect(chips((await set(w, 2, { wounds: [] })).body)[rule.colour]).toBe(2)
  })

  it('stops at the chip cap', async () => {
    giving()
    const w = world()
    const cap = tokens.cap.base + tokens.cap.perLevel
    await set(w, 0, { chips: { [rule.colour]: cap } })
    const r = await set(w, 1, { wounds: ['Might'] })
    expect(r.status).toBe(200)
    expect(chips(r.body)[rule.colour]).toBe(cap)
    expect(w.logLines()).toEqual(['Ash took a Wound'])
  })
})

describe('the table log (VTTER-88)', () => {
  const post = (w: ReturnType<typeof world>, who: string, rev: number, tokens: object) => w.call('POST', `/games/${G1}/live`, who, { rev, tokens })
  const say = (w: ReturnType<typeof world>, who: string, text: unknown, game = G1) => w.call('POST', `/games/${game}/log`, who, { text })
  const read = (w: ReturnType<typeof world>, who: string) => w.call('GET', `/games/${G1}/log`, who)
  const hide = (w: ReturnType<typeof world>, who: string, id: string, hidden: unknown = true) =>
    w.call('PUT', `/games/${G1}/log`, who, { id, hidden })

  it('lets members read each other’s messages, and says nothing of who they are but their name', async () => {
    const w = world()
    expect((await say(w, ANA, '  hello  ')).status).toBe(201)
    const r = await read(w, BEN)
    expect(r.body.entries).toEqual([expect.objectContaining({ type: 'message', mine: false, author: 'ana', text: 'hello' })])
    expect(Object.keys(r.body.entries[0]).sort()).toEqual(['author', 'createdAt', 'id', 'mine', 'text', 'type'])
    expect(r.text).not.toMatch(/sub-|table#/)
    expect(w.nudges.at(-1)!.message).toEqual({ type: 'log' })
  })

  it('answers someone who isn’t a member the same 404 for every log route', async () => {
    const w = world()
    const { body } = await say(w, ANA, 'secret plan')
    for (const res of [await read(w, EVE), await say(w, EVE, 'hi'), await hide(w, EVE, body.id), await say(w, ANA, 'hi', G2)]) {
      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Game not found' })
    }
    expect(w.logLines()).toEqual(['secret plan'])
  })

  it('lets only the GM hide a message, and keeps its text from players', async () => {
    const w = world()
    const { body } = await say(w, ANA, 'rude words')
    expect((await hide(w, ANA, body.id)).status).toBe(403)
    expect((await hide(w, GM, body.id)).body).toMatchObject({ hidden: true, text: 'rude words' })
    for (const who of [ANA, BEN]) {
      const r = await read(w, who)
      expect(r.body.entries[0]).toMatchObject({ hidden: true, text: '' })
      expect(r.text).not.toContain('rude words')
    }
    expect((await read(w, GM)).body.entries[0].text).toBe('rude words')
    expect((await hide(w, GM, body.id, false)).status).toBe(200)
    expect((await read(w, BEN)).body.entries[0].text).toBe('rude words')
  })

  it('refuses bad text, ids and flags, too many messages and unknown entries', async () => {
    const w = world()
    expect((await say(w, ANA, '   ')).status).toBe(400)
    expect((await say(w, ANA, 7)).status).toBe(400)
    expect((await hide(w, GM, 'nope')).status).toBe(400)
    expect((await hide(w, GM, '2026-12-19T12:00:00.000Z#00000000', 'yes')).status).toBe(400)
    expect((await hide(w, GM, '2026-12-19T12:00:00.000Z#00000000')).status).toBe(404)
    expect((await w.call('GET', `/games/${G1}/log?before=x`, ANA)).status).toBe(400)
    expect((await w.call('DELETE', `/games/${G1}/log`, ANA)).status).toBe(405)
    w.fillLog()
    expect((await say(w, ANA, 'again')).status).toBe(429)
  })

  it('records the session’s draw, a lost bet going to Dread, the stage and the end, and names no scene', async () => {
    const w = world({ status: 'paused' })
    await resume(w, 0)
    expect(w.logLines()[0]).toMatch(/Ash drew \d.*Bryn drew \d/)
    // The draw is random and may deal Ash no white, so hand Ash the one to bet.
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, character: { id: ANA_CHARACTER, set: { chips: { white: 1 } } } })
    await post(w, GM, 2, { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' })
    expect(w.logLines()[1]).toBe('Ash: Gamble (white) lost to Dread')
    const staged = await w.call('POST', `/games/${G1}/live`, GM, { rev: 3, stage: { sceneId: 'caught-in-the-drift', mapId: null } })
    expect(staged.status).toBe(200)
    expect(w.logLines().at(-1)).toBe('The stage changed')
    expect(w.logLines().join()).not.toContain('caught-in-the-drift')
  })

  it('logs a Wound taken, but not one healed or another value changing', async () => {
    const w = world()
    const set = (rev: number, values: object) => w.call('POST', `/games/${G1}/live`, GM, { rev, character: { id: ANA_CHARACTER, set: values } })
    await set(0, { grit: 1 })
    await set(1, { wounds: ['Might'] })
    await set(2, { wounds: [] })
    expect(w.logLines()).toEqual(['Ash took a Wound'])
  })

  it('records the end of the adventure', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 0 })).status).toBe(200)
    expect(w.logLines()).toEqual(['The adventure ended'])
  })

  it('keeps a saved change when the log can’t be written', async () => {
    const w = world({ status: 'paused' })
    w.breakLog()
    expect((await resume(w, 0)).status).toBe(200)
  })
})

// Tokens on the stage map (VTTER-112): who may move, show and mark them, and what each member is sent.
describe('tokens on the stage map', () => {
  const MAP = '33333333-3333-4333-8333-333333333333'
  const hex = (col: number, row: number) => row * 12 + col
  const START = hex(2, 8)
  const object = (id: string, kind: string, type: string, at: number, extra: object = {}) => ({ id, kind, type, at: [at, 1], ...extra })
  const table = async (extra: object[] = [], floor: number[] = [0, 144]) => {
    const w = world()
    const map = {
      id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', width: 12, height: 12, createdAt: 'x', updatedAt: 'x',
      objects: [
        { ...object('ground', 'space', 'earth', 0), at: floor },
        object('s', 'portal', 'start', START),
        object('rat', 'entity', 'foe', hex(8, 2), { name: 'Bilge Rat', note: 'ambush' }),
        object('rat2', 'entity', 'foe', hex(9, 2), { name: 'Bilge Rat' }),
        object('spy', 'entity', 'foe', hex(5, 5), { name: 'The Spy', gmOnly: true }),
        ...extra,
      ],
    }
    w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, stage: { sceneId: null, mapId: MAP } })
    const view = async (who: string) => (await w.call('GET', `/games/${G1}/live`, who))
    const send = async (who: string, change: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view(who)).body.rev, ...change })
    return { w, view, send }
  }
  const ANA_PIECE = `c:${ANA_CHARACTER}`
  const piece = (body: { pieces: { id: string }[] }, id: string) => body.pieces.find(p => p.id === id) as Record<string, unknown> | undefined

  it('sends a player the characters on the Start hex and no foe until the GM shows it', async () => {
    const t = await table()
    const r = await t.view(ANA)
    expect(r.body.pieces.map((p: { id: string }) => p.id)).toEqual([ANA_PIECE, `c:${BEN_CHARACTER}`])
    expect(piece(r.body, ANA_PIECE)).toMatchObject({ at: START, speed: creation.speed, mine: true, canMove: true })
    // One creature a hex: the second character starts beside the first.
    expect(piece(r.body, `c:${BEN_CHARACTER}`)!.at).not.toBe(START)
    expect(piece(r.body, `c:${BEN_CHARACTER}`)).toMatchObject({ mine: false, canMove: false })
    for (const secret of ['Bilge', 'Spy', 'e:rat', 'ambush', GM, ANA, BEN]) expect(r.text).not.toContain(secret)

    expect((await t.send(GM, { show: { pieces: ['e:rat'], shown: true } })).status).toBe(200)
    const after = await t.view(ANA)
    expect(piece(after.body, 'e:rat')).toMatchObject({ name: 'Bilge Rat 1', canMove: false })
    expect(piece(after.body, 'e:rat2')).toBeUndefined()
    expect(after.text).not.toContain('Spy')
  })

  it('never shows a GM-only Entity', async () => {
    const t = await table()
    expect((await t.send(GM, { show: { pieces: ['e:spy'], shown: true } })).status).toBe(400)
    expect(piece((await t.view(GM)).body, 'e:spy')).toMatchObject({ concealed: true, shown: false })
  })

  it('lets a player move only their own character, and only within Speed', async () => {
    const t = await table()
    const two = hex(2, 8 - creation.speed)
    expect((await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 8 - creation.speed - 1) } })).status).toBe(400)
    const moved = await t.send(ANA, { move: { piece: ANA_PIECE, to: two } })
    expect(moved.status).toBe(200)
    expect(piece(moved.body, ANA_PIECE)!.at).toBe(two)
    expect(piece((await t.view(BEN)).body, ANA_PIECE)!.at).toBe(two)
    // Another's character, a foe and a token that doesn't exist are all refused alike.
    for (const id of [`c:${BEN_CHARACTER}`, 'e:rat', 'e:spy', 'e:nothing']) {
      const no = await t.send(ANA, { move: { piece: id, to: two } })
      expect([no.status, no.body.error]).toEqual([403, 'You can only move your own character'])
    }
  })

  it('refuses a Move into a taken hex, for the player and the GM alike', async () => {
    const t = await table()
    const ben = piece((await t.view(ANA)).body, `c:${BEN_CHARACTER}`)!.at
    for (const who of [ANA, GM]) {
      const no = await t.send(who, { move: { piece: ANA_PIECE, to: ben } })
      expect([no.status, no.body.error]).toEqual([400, 'Someone is already in that hex'])
    }
    // Ben's character stays put when Ana's leaves the Start.
    expect((await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 9) } })).status).toBe(200)
    expect(piece((await t.view(BEN)).body, `c:${BEN_CHARACTER}`)!.at).toBe(ben)
  })

  it('holds a hidden foe’s hex without telling a player one is there', async () => {
    const t = await table()
    await t.send(GM, { move: { piece: 'e:rat', to: hex(2, 9) } })
    const no = await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 9) } })
    expect(no.status).toBe(400)
    expect(no.body.error).toMatch(/farther than one Move/)
  })

  it('lets the GM move anything anywhere, and only on the map', async () => {
    const t = await table()
    expect((await t.send(GM, { move: { piece: 'e:spy', to: hex(0, 0) } })).status).toBe(200)
    expect((await t.send(GM, { move: { piece: ANA_PIECE, to: hex(11, 11) } })).status).toBe(200)
    expect((await t.send(GM, { move: { piece: ANA_PIECE, to: 144 } })).status).toBe(400)
  })

  it('keeps a player on the drawn floor, off rock and behind walls, and lets the GM through all of it (VTTER-304)', async () => {
    // The floor is the rows above 9. Rock lies beside the Start, and a wall runs all the way round one hex of the floor.
    const [blank, rock, walled] = [hex(2, 9), hex(3, 8), hex(2, 7)]
    const ring = edgesAround({ width: 12, height: 12 }, walled).sort((a, b) => a - b).flatMap(e => [e, 1])
    const wall = { id: 'w', kind: 'route', type: 'wall', line: 'edge', at: ring }
    const setUp = () => table([object('r', 'space', 'chasm', rock), wall], [0, hex(0, 9)])
    const t = await setUp()
    for (const to of [blank, rock, walled]) {
      const no = await t.send(ANA, { move: { piece: ANA_PIECE, to } })
      expect([no.status, no.body.error], String(to)).toEqual([400, expect.stringMatching(/farther than one Move .* or the way is blocked/)])
      const fresh = await setUp()
      for (const id of [ANA_PIECE, 'e:rat']) {
        expect((await fresh.send(GM, { move: { piece: id, to } })).status, `${id} to ${to}`).toBe(200)
        await fresh.send(GM, { move: { piece: id, to: hex(11, 0) } })
        await fresh.send(GM, { move: { piece: id, to: hex(10, id === ANA_PIECE ? 0 : 1) } })
      }
    }
    // Put out of bounds, a player's own token gets back only along a legal path.
    await t.send(GM, { move: { piece: ANA_PIECE, to: hex(8, 11) } })
    expect((await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(8, 10) } })).status).toBe(400)
    await t.send(GM, { move: { piece: ANA_PIECE, to: hex(8, 9) } })
    expect((await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(8, 8) } })).status).toBe(200)
  })

  it('leaves a character unplaced when no Start can be entered, until the GM places it (VTTER-304)', async () => {
    const t = await table([object('r', 'space', 'chasm', START)])
    expect(piece((await t.view(ANA)).body, ANA_PIECE)!.at).toBeNull()
    expect((await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 9) } })).body.error).toBe('The Game Master places your token first')
    expect((await t.send(GM, { move: { piece: ANA_PIECE, to: hex(2, 9) } })).status).toBe(200)
    expect(piece((await t.view(ANA)).body, ANA_PIECE)!.at).toBe(hex(2, 9))
  })

  it('keeps show and marks for the GM, and drops a link to a hidden token from a player', async () => {
    const t = await table()
    for (const change of [{ show: { pieces: ['e:rat'], shown: true } }, { mark: { piece: ANA_PIECE, mark: 'counter', value: true } }]) {
      expect((await t.send(ANA, change)).status).toBe(403)
    }
    expect((await t.send(GM, { mark: { piece: ANA_PIECE, mark: 'clash', value: 'e:rat' } })).status).toBe(200)
    expect(piece((await t.view(GM)).body, 'e:rat')!.links).toEqual({ clash: ANA_PIECE })
    const hidden = await t.view(ANA)
    expect(piece(hidden.body, ANA_PIECE)!.links).toEqual({})
    expect(hidden.text).not.toContain('e:rat')
    // Linking another lets the first go.
    await t.send(GM, { mark: { piece: ANA_PIECE, mark: 'clash', value: `c:${BEN_CHARACTER}` } })
    expect(piece((await t.view(GM)).body, 'e:rat')!.links).toEqual({})
    expect((await t.send(GM, { mark: { piece: ANA_PIECE, mark: 'nothing', value: true } })).status).toBe(400)
  })

  it('refuses a stale change, names no hidden token to the table, and clears places at the end', async () => {
    const t = await table()
    expect((await t.w.call('POST', `/games/${G1}/live`, GM, { rev: 0, move: { piece: ANA_PIECE, to: 0 } })).status).toBe(409)
    await t.send(GM, { move: { piece: 'e:rat', to: 0 } })
    expect((await t.view(ANA)).body.lastChange.what).toBe('The tokens on the map changed')
    await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 9) } })
    expect((await t.view(BEN)).body.lastChange.what).toBe('Ash moved')
    const { rev } = (await t.view(GM)).body
    expect((await t.w.call('POST', `/games/${G1}/live/end`, GM, { rev })).status).toBe(200)
    expect(t.w.states.get(`${GM}/${G1}`)!.places).toEqual({})
  })
})

describe('POST /games/:id/live: dice thrown freely (VTTER-266)', () => {
  const post = (w: ReturnType<typeof world>, who: string, rev: number, dice: object) => w.call('POST', `/games/${G1}/live`, who, { rev, dice })
  const throws = async (w: ReturnType<typeof world>, who: string) => (await w.call('GET', `/games/${G1}/live`, who)).body.throws

  it('rolls here, shows every member the same faces and writes the throw in the log', async () => {
    const w = world()
    w.deps.live!.rng = () => 0.5
    // What a page says they show is never read.
    const r = await post(w, ANA, 0, { throw: { d6: 2 }, faces: [6, 6], total: 12 })
    expect(r.status, r.text).toBe(200)
    const rolls = [{ n: 1, who: 'Ash', label: '', sides: 6, dice: [{ face: 4, wave: 0 }, { face: 4, wave: 0 }], total: 8 }]
    expect(await throws(w, ANA)).toEqual([{ n: 1, mine: true, total: 8, rolls }])
    for (const who of [BEN, GM]) expect(await throws(w, who)).toEqual([{ n: 1, mine: false, total: 8, rolls }])
    expect(w.logLines()).toEqual(['Ash: free roll, 2d6: 4, 4 = 8'])
    expect(r.body.characters).toEqual((await w.call('GET', `/games/${G1}/live`, ANA)).body.characters)
    for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
    expect((await post(w, EVE, 1, { throw: { d6: 1 } })).status).toBe(404)
    expect((await post(w, ANA, 1, { throw: { d7: 1 } })).status).toBe(400)
  })

  it('keeps the GM\'s throw to the GM, with no word to the players, until the GM shows it', async () => {
    const w = world()
    w.deps.live!.rng = () => 0
    expect((await post(w, GM, 0, { throw: { d20: 1 } })).body.throws).toMatchObject([{ n: 1, secret: true, mine: true }])
    const ana = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(ana.body.throws).toEqual([])
    expect(ana.body.lastChange.what).toBe('Dice were thrown')
    // It is in the GM's own log at once, and nobody else is sent it or told that the log changed.
    const log = async (who: string) => (await w.call('GET', `/games/${G1}/log`, who)).body.entries
    expect(await log(GM)).toMatchObject([{ text: 'The GM: free roll, 1d20: 1', gmOnly: true }])
    for (const who of [ANA, BEN]) expect(await log(who)).toEqual([])
    expect(w.nudges.filter(n => n.message.type === 'log').map(n => n.memberIds)).toEqual([[GM]])
    expect((await post(w, ANA, 1, { share: 1 })).status).toBe(403)
    expect((await post(w, GM, 1, { share: 1 })).status).toBe(200)
    expect(await throws(w, ANA)).toMatchObject([{ n: 1, total: 1, rolls: [{ who: 'The GM' }] }])
    for (const who of [ANA, BEN]) expect(await log(who)).toMatchObject([{ text: 'The GM: free roll, 1d20: 1' }])
    expect((await log(ANA))[0].gmOnly).toBeUndefined()
    expect((await post(w, GM, 2, { share: 1 })).status).toBe(400)
  })

  it('gives a player the page before when the newest holds only the GM\'s own rolls', async () => {
    const w = world()
    w.pageLog(2)
    await w.call('POST', `/games/${G1}/log`, ANA, { text: 'hello' })
    for (let rev = 0; rev < 5; rev++) await post(w, GM, rev, { throw: { d6: 1 } })
    const { body } = await w.call('GET', `/games/${G1}/log`, ANA)
    expect(body.entries.map((e: { text: string }) => e.text)).toEqual(['hello'])
    expect(body.hasMore).toBe(false)
    expect((await w.call('GET', `/games/${G1}/log`, GM)).body.entries).toHaveLength(2)
  })

  it('keeps only the newest throws, through changes that have nothing to do with them', async () => {
    const w = world()
    for (let rev = 0; rev < 7; rev++) expect((await post(w, ANA, rev, { throw: { d6: 1 } })).status).toBe(200)
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 7, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect((await throws(w, BEN)).map((t: { n: number }) => t.n)).toEqual([3, 4, 5, 6, 7])
  })

  it('has no secrets from the one player of a solo Game', async () => {
    const w = world()
    w.games.set(G1, { ...w.games.get(G1)!, solo: true, memberIds: [GM] })
    expect((await post(w, GM, 0, { throw: { d6: 1 } })).body.throws[0].secret).toBeUndefined()
    expect(w.logLines()).toHaveLength(1)
  })
})

describe('POST /games/:id/live: checks the GM calls for (VTTER-228)', () => {
  const degree = (id: string) => roller.check.degrees.find(d => d.id === id)!
  const { base } = roller.table.contest
  const DC = core.difficulties[2].dc
  const LABEL = 'Notice the false floor'
  /** Faces for the dice to land on, in turn: the die's sides, then the face. */
  const dice = (w: ReturnType<typeof world>, ...faces: [number, number][]) => {
    let calls = 0
    // What is drawn from the bag after them is always its first colour.
    w.deps.live!.rng = () => { const next = faces[calls++]; return next ? (next[1] - 0.5) / next[0] : 0 }
    return () => calls
  }
  async function table() {
    const w = world()
    const view = async (who: string) => (await w.call('GET', `/games/${G1}/live`, who)).body
    const post = async (who: string, change: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view(who)).rev, ...change })
    const check = (who: string, c: object) => post(who, { check: c })
    const ok = async (who: string, c: object) => { const r = await check(who, c); expect(r.status, r.text).toBe(200); return r.body }
    const log = async (who: string) => (await w.call('GET', `/games/${G1}/log`, who)).body.entries
    const chips = (id: string, set: object) => post(GM, { character: { id, set: { chips: { white: 0, red: 0, blue: 0, mythic: 0, ...set } } } })
    const call = async (over: object = {}) => {
      const body = await ok(GM, { do: 'call', call: { label: LABEL, attribute: 'Might', skill: '', kind: 'single', dc: DC, characterIds: [ANA_CHARACTER], ...over } })
      return body.calls.called.at(-1).n as number
    }
    return { w, view, post, check, ok, log, chips, call }
  }
  const held = (body: { characters: { characterId: string; state: { chips: Record<string, number> } }[] }, id = ANA_CHARACTER) =>
    body.characters.find(c => c.characterId === id)!.state.chips

  /** Every answer a player gets around a roll of `face`: the table before it, the roll itself, a stale change, and the table and log after. */
  async function heard(t: Awaited<ReturnType<typeof table>>, face: number, over: object = {}) {
    const n = await t.call(over)
    const said = [JSON.stringify(await t.view(ANA)), JSON.stringify(await t.view(BEN))]
    dice(t.w, [20, face])
    const roll = await t.check(ANA, { do: 'roll', n, characterId: ANA_CHARACTER })
    expect(roll.status, roll.text).toBe(200)
    said.push(roll.text)
    // A stale change answers with the table too.
    const stale = await t.w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, check: { do: 'free', characterId: ANA_CHARACTER, attribute: 'Might', skill: '' } })
    expect(stale.status).toBe(409)
    said.push(stale.text)
    for (const who of [ANA, BEN]) said.push(JSON.stringify(await t.view(who)), JSON.stringify(await t.log(who)))
    return said.join('\n')
  }
  /** What stays the GM's, whatever the Game's settings are. */
  const neverSaid = (all: string) => {
    expect(all).not.toMatch(/"(dc|difficulty|hint|label":"Notice|called|kind|succeeded|offers|only|open|targetOpen|secret)"/)
    expect(all).not.toContain(LABEL)
    expect(all).not.toContain(core.difficulties[2].name)
    for (const id of [GM, ANA, BEN]) expect(all).not.toContain(id)
  }
  const cards = async (t: Awaited<ReturnType<typeof table>>, who: string) => (await t.log(who)).filter((e: LogRecord) => e.type === 'roll').map((e: LogRecord) => e.roll!)
  const landed: [number, string][] = [[20, 'triumph'], [1, 'fumble'], [DC + 3, 'strong'], [DC - 2, 'success'], [DC - 3, 'cost'], [DC - 6, 'failure']]
  const setting = gameSettingsOf().find(s => s.targets.length)!

  it.each(landed)('tells every player how a %i came out, and never sends them the DC while the setting is off: %s (VTTER-333)', async (face, id) => {
    const t = await table()
    const all = await heard(t, face)
    neverSaid(all)
    expect(all).not.toMatch(/"target"/)
    for (const who of [ANA, BEN]) {
      const [card] = await cards(t, who)
      expect(card).toMatchObject({ who: 'Ash', what: 'Might', total: face + 2, ...([1, 20].includes(face) ? { natural: face } : {}) })
      expect(card.results).toEqual([{ degree: degree(id).label, tone: degree(id).tone, text: degree(id).hint }])
      // The same card is on the stage as the dice land.
      expect((await t.view(who)).throws).toMatchObject([{ mine: who === ANA, total: face + 2, label: 'Might', card }])
    }
  })

  it('shows players the DC before the roll and on the result once the GM turns the setting on (VTTER-333)', async () => {
    const t = await table()
    t.w.games.get(G1)!.settings = { [setting.id]: setting.targets[0] }
    const n = await t.call()
    expect((await t.view(ANA)).calls.prompts).toMatchObject([{ n, target: DC }])
    // Only whoever rolls is asked.
    expect(JSON.stringify((await t.view(BEN)).calls)).not.toContain('target')
    await t.ok(GM, { do: 'cancel', n })
    neverSaid(await heard(t, DC - 2))
    for (const who of [ANA, BEN]) expect((await cards(t, who))[0].results).toEqual([{ degree: degree('success').label, tone: degree('success').tone, text: degree('success').hint, target: { name: roller.check.targetLabel, value: DC } }])
  })

  it('never shows an earlier roll\'s DC when the setting is turned on, nor hides one already shown (VTTER-333)', async () => {
    const t = await table()
    await heard(t, DC - 2)
    t.w.games.get(G1)!.settings = { [setting.id]: setting.targets[0] }
    await heard(t, DC - 2)
    t.w.games.get(G1)!.settings = { [setting.id]: setting.default }
    await heard(t, DC - 2)
    expect((await cards(t, ANA)).map((c: { results: { target?: unknown }[] }) => c.results[0].target !== undefined)).toEqual([false, true, false])
    expect((await t.view(BEN)).throws.map((x: { card: { results: { target?: unknown }[] } }) => x.card.results[0].target !== undefined)).toEqual([false, true, false])
    // The GM reads every one, and which of them players can't.
    expect((await cards(t, GM)).map((c: { results: { only?: string; target: { value: number } }[] }) => [c.results[0].only, c.results[0].target.value])).toEqual([['target', DC], [undefined, DC], ['target', DC]])
  })

  it('sends players only the total of a check the GM made secret, with the setting on or off (VTTER-333)', async () => {
    for (const value of [setting.default, setting.targets[0]]) {
      const t = await table()
      t.w.games.get(G1)!.settings = { [setting.id]: value }
      const all = await heard(t, DC - 2, { secret: true })
      neverSaid(all)
      expect(all).not.toMatch(/"(target|degree|tone|results)"/)
      for (const d of roller.check.degrees) expect(all).not.toContain(d.label)
      expect((await t.view(BEN)).throws).toMatchObject([{ total: DC }])
      expect((await cards(t, GM))[0].results).toMatchObject([{ degree: degree('success').label, only: 'all', label: LABEL }])
    }
    const t = await table()
    expect((await t.check(GM, { do: 'call', call: { attribute: 'Might', skill: '', kind: 'single', dc: DC, characterIds: [ANA_CHARACTER], secret: 'yes' } })).status).toBe(400)
  })

  it('keeps how a roll came out the GM\'s in a log from before players saw it (VTTER-333)', () => {
    const at = '2026-12-01T00:00:00.000Z'
    const old = { id: `${at}#aaaaaaaa`, type: 'roll', text: 'x', author: null, createdAt: at, roll: { who: 'Ash', what: 'Might', dice: [{ sides: 20, faces: [14] }], added: [], total: 16, result: { label: LABEL, dc: DC, degree: 'Success', tone: 'success' } } } as unknown as LogRecord
    expect(toLogView(old, ANA, false).roll).toEqual({ who: 'Ash', what: 'Might', dice: [{ sides: 20, faces: [14] }], added: [], total: 16 })
    expect(toLogView(old, GM, true).roll!.results).toEqual([{ degree: 'Success', tone: 'success', label: LABEL, target: { name: 'DC', value: DC }, only: 'all' }])
  })

  it.each(landed)('shows the GM the DC, the total and the degree of a %i: %s', async (face, id) => {
    const t = await table()
    // Might 2 against the DC, so DC - 2 on the die is just enough.
    const n = await t.call()
    dice(t.w, [20, face])
    await t.ok(ANA, { do: 'roll', n, characterId: ANA_CHARACTER })
    const gm = await t.view(GM)
    expect(gm.calls.called).toMatchObject([{ label: LABEL, dc: DC, difficulty: core.difficulties[2].name, seats: [{ who: 'Ash', result: { total: face + 2, natural: face, degree: degree(id).label } }] }])
    expect((await t.log(GM)).find((e: LogRecord) => e.type === 'roll').roll.results).toMatchObject([{ target: { value: DC }, degree: degree(id).label, label: LABEL }])
    // The token each side takes by itself.
    expect(held(gm).white).toBe(degree(id).gives ? 1 : 0)
    expect(gm.table.dread.white).toBe(degree(id).potGives ? 1 : 0)
  })

  it('asks only the characters picked, and lets nobody roll for another player or twice', async () => {
    const t = await table()
    const n = await t.call({ skill: null })
    expect((await t.view(ANA)).calls).toEqual({ prompts: [{ n, characterId: ANA_CHARACTER, who: 'Ash', attribute: 'Might', skill: null, ups: 0, downs: 0, weighs: [] }], helps: [] })
    expect((await t.view(BEN)).calls).toEqual({ prompts: [], helps: [] })
    const roll = { do: 'roll', n, characterId: ANA_CHARACTER, skill: 'Insight' }
    expect((await t.check(BEN, roll)).status).toBe(403)
    expect((await t.check(BEN, { ...roll, characterId: BEN_CHARACTER })).status).toBe(400)
    expect((await t.check(EVE, roll)).status).toBe(404)
    dice(t.w, [20, 10])
    // A total or a face in the request is never read.
    expect((await t.ok(ANA, { ...roll, total: 40, natural: 20 })).calls.prompts).toEqual([])
    expect((await t.view(GM)).calls.called[0].seats[0].result.total).toBe(12)
    expect((await t.log(ANA)).at(-1).roll.what).toBe('Insight (Might + Insight)')
    expect((await t.check(ANA, roll)).status).toBe(400)
  })

  it('keeps calling, helping, hindering, settling and taking back to the GM', async () => {
    const t = await table()
    const n = await t.call()
    const about = { n, characterId: ANA_CHARACTER }
    for (const c of [
      { do: 'call', call: { attribute: 'Might', skill: '', dc: 8, characterIds: [BEN_CHARACTER] } }, { do: 'cancel', n },
      { do: 'helper', ...about, helper: BEN_CHARACTER }, { do: 'hinder', ...about, reason: 'x' }, { do: 'settle', ...about, pot: true },
    ]) expect((await t.check(ANA, c)).status).toBe(403)
    await t.ok(GM, { do: 'cancel', n })
    expect((await t.view(ANA)).calls.prompts).toEqual([])
  })

  it('adds a Peril for each Wound to the Attribute and for each Oathbreak on Spirit, cancelled one for one', async () => {
    const t = await table()
    const [d4, d6] = core.plunderDice
    await t.post(GM, { character: { id: ANA_CHARACTER, set: { wounds: ['Might', 'Might', 'Grace'], oathbreaks: 1 } } })
    const n = await t.call()
    expect((await t.view(ANA)).calls.prompts[0]).toMatchObject({ ups: 0, downs: 2, weighs: [{ live: 'wounds', count: 2 }] })
    const rolled = dice(t.w, [20, 10], [d6, 5])
    await t.ok(ANA, { do: 'roll', n, characterId: ANA_CHARACTER })
    expect(rolled()).toBe(2)
    expect((await t.log(ANA)).at(-1).roll).toMatchObject({ total: 10 + 2 - 5, dice: [{ sides: 20, faces: [10] }, { sides: d6, faces: [5], minus: true, name: 'Peril' }] })
    // One Plunder leaves one Peril: a d4. The same state weighs on a roll from the sheet, which has no DC.
    const again = await t.call({ ups: 1 })
    dice(t.w, [20, 10], [d4, 4])
    await t.ok(ANA, { do: 'roll', n: again, characterId: ANA_CHARACTER })
    dice(t.w, [20, 10], [d4, 1])
    const called = (await t.view(GM)).calls.called
    await t.ok(ANA, { do: 'free', characterId: ANA_CHARACTER, attribute: 'Spirit', skill: '' })
    expect((await t.log(GM)).at(-1).roll).toEqual({ who: 'Ash', what: 'Spirit', dice: [{ sides: 20, faces: [10] }, { sides: d4, faces: [1], minus: true, name: 'Peril' }], added: [{ label: 'Spirit', value: 1 }], total: 10 })
    expect((await t.view(GM)).calls.called).toEqual(called)
  })

  it('takes a chip gambled or spent before the roll, and refuses one the character has no chip for', async () => {
    const t = await table()
    const [d4, d6] = core.plunderDice
    await t.chips(ANA_CHARACTER, { white: 2, blue: 1 })
    const roll = (n: number, stake: object) => ({ do: 'roll', n, characterId: ANA_CHARACTER, stake })
    let n = await t.call()
    expect((await t.check(ANA, roll(n, { bet: 'red' }))).status).toBe(400)
    expect((await t.check(ANA, roll(n, { spend: 'move' }))).status).toBe(400)
    // A blue is only spent, never gambled.
    expect((await t.check(ANA, roll(n, { bet: 'blue' }))).status).toBe(400)
    // White: two Plunders. A plain failure loses it.
    dice(t.w, [20, 2], [d6, 1])
    expect(held(await t.ok(ANA, roll(n, { bet: 'white' })))).toMatchObject({ white: 1, blue: 1 })
    // A white chip spent for one Plunder.
    n = await t.call()
    dice(t.w, [20, 11], [d4, 3])
    expect(held(await t.ok(ANA, roll(n, { spend: 'plunder' })))).toMatchObject({ white: 0 })
    expect((await t.view(GM)).calls.called.at(-1).seats[0].result.total).toBe(11 + 2 + 3)
  })

  it('spends a spend-only colour of another GameSet only when it changes something', async () => {
    const { bets, tokens: own } = rollerOf('emberreach')!
    bets!.colours.blue = { upgrade: { failure: 'cost' } }
    own!.bet.colours.blue = { text: 'x', spendOnly: true }
    try {
      const t = await table()
      await t.chips(ANA_CHARACTER, { blue: 2 })
      const roll = async (face: number) => {
        const n = await t.call()
        dice(t.w, [20, face])
        return held(await t.ok(ANA, { do: 'roll', n, characterId: ANA_CHARACTER, stake: { bet: 'blue' } }))
      }
      expect(await roll(DC - 2)).toMatchObject({ blue: 2 })
      expect(await roll(2)).toMatchObject({ blue: 1 })
      expect((await t.view(GM)).calls.called.at(-1).seats[0].result.degree).toBe(degree('cost').label)
    } finally {
      delete bets!.colours.blue
      delete own!.bet.colours.blue
    }
  })

  it('lets the ally the GM named give a Plunder, and nobody else', async () => {
    const t = await table()
    const n = await t.call()
    const help = { do: 'help', n, characterId: ANA_CHARACTER }
    expect((await t.check(BEN, help)).status).toBe(400)
    await t.ok(GM, { do: 'helper', n, characterId: ANA_CHARACTER, helper: BEN_CHARACTER })
    expect((await t.view(BEN)).calls).toEqual({ prompts: [], helps: [{ n, characterId: ANA_CHARACTER, who: 'Ash', helper: 'Bryn' }] })
    expect((await t.check(ANA, help)).status).toBe(403)
    expect((await t.ok(BEN, help)).calls.helps).toEqual([])
    expect((await t.view(ANA)).calls.prompts[0]).toMatchObject({ ups: roller.table.help.ups, helper: { who: 'Bryn', gave: true } })
    expect((await t.check(BEN, help)).status).toBe(400)
  })

  it('adds a Peril for one white Dread chip, with its reason, once a roll', async () => {
    const t = await table()
    const n = await t.call()
    const hinder = { do: 'hinder', n, characterId: ANA_CHARACTER, reason: 'The floor is slick' }
    expect((await t.check(GM, hinder)).status).toBe(400) // no chip to pay with
    await t.post(GM, { table: { dread: pile(2) } })
    expect((await t.ok(GM, hinder)).table.dread).toEqual(pile(1))
    expect((await t.view(ANA)).calls.prompts[0]).toMatchObject({ downs: 1, hindered: 'The floor is slick' })
    expect((await t.check(GM, hinder)).status).toBe(400)
  })

  it('lets the GM settle a Success at a cost once, with no word of it to the players', async () => {
    const t = await table()
    const n = await t.call()
    dice(t.w, [20, DC - 3])
    await t.ok(ANA, { do: 'roll', n, characterId: ANA_CHARACTER })
    const before = await t.view(ANA)
    const said = await t.log(ANA)
    const settle = { do: 'settle', n, characterId: ANA_CHARACTER, pot: true }
    expect((await t.ok(GM, settle)).table.dread).toEqual(pile(1))
    expect((await t.check(GM, settle)).status).toBe(400)
    expect((await t.view(ANA)).lastChange).toEqual(before.lastChange)
    expect(await t.log(ANA)).toEqual(said)
    expect((await t.log(GM)).at(-1).gmOnly).toBe(true)
  })

  it('counts a group: it succeeds when at least half do, and only the GM is told', async () => {
    const t = await table()
    const n = await t.call({ kind: 'group', characterIds: [ANA_CHARACTER, BEN_CHARACTER] })
    dice(t.w, [20, 15], [20, 2])
    await t.ok(ANA, { do: 'roll', n, characterId: ANA_CHARACTER })
    expect((await t.view(GM)).calls.called[0].group).toEqual({ need: 1, succeeded: 1, done: false, passed: true })
    await t.ok(BEN, { do: 'roll', n, characterId: BEN_CHARACTER })
    expect((await t.view(GM)).calls.called[0].group).toEqual({ need: 1, succeeded: 1, done: true, passed: true })
    expect((await t.log(GM)).at(-1)).toMatchObject({ text: `${LABEL}: 1 of 2 succeeded, so the group succeeds`, gmOnly: true })
    expect(JSON.stringify(await t.log(BEN))).not.toContain('succeed')
  })

  it('sets a contest\'s DC from the foe\'s own Attribute, whatever the request says', async () => {
    const t = await table()
    const foe = pocketwarden.enemies[0] as { id: string; name: string; attributes: Record<string, number> }
    const against = { list: 'enemies', id: foe.id, attribute: 'Grace', bonus: 2 }
    await t.call({ kind: 'contest', dc: 1, against })
    expect((await t.view(GM)).calls.called[0]).toMatchObject({ dc: base + foe.attributes.grace + 2, against: foe.name })
    expect(JSON.stringify(await t.view(ANA))).not.toContain(foe.name)
    expect((await t.check(GM, { do: 'call', call: { attribute: 'Might', skill: '', kind: 'contest', characterIds: [ANA_CHARACTER], against: { ...against, id: 'nobody' } } })).status).toBe(400)
  })

  it('refuses a call that names what the GameSet lacks, and drops every check when the adventure ends', async () => {
    const t = await table()
    const good = { attribute: 'Might', skill: '', dc: 13, characterIds: [ANA_CHARACTER] }
    for (const bad of [{ attribute: 'Luck' }, { skill: 'Juggling' }, { kind: 'duel' }, { dc: 0 }, { dc: undefined }, { characterIds: [] }, { characterIds: [G2] }, { ups: 99 }]) {
      expect((await t.check(GM, { do: 'call', call: { ...good, ...bad } })).status, JSON.stringify(bad)).toBe(400)
    }
    await t.ok(GM, { do: 'call', call: good })
    const { rev } = await t.view(GM)
    const ended = await t.w.call('POST', `/games/${G1}/live/end`, GM, { rev })
    expect(ended.status, ended.text).toBe(200)
    expect(ended.body.live).not.toHaveProperty('calls')
    expect(t.w.states.get(`${GM}/${G1}`)?.checks ?? []).toEqual([])
  })

  describe('rolled as soon as the GM calls (VTTER-347)', () => {
    /** Who has the Game open, as their last heartbeats say. */
    const here = (t: Awaited<ReturnType<typeof table>>, ...who: string[]) => {
      t.w.deps.presence.presenceOf = async ids => Object.fromEntries(ids.filter(id => who.includes(id)).map(id => [id, { gameId: G1, seenAt: Date.now() }]))
    }
    const set = (t: Awaited<ReturnType<typeof table>>, who: string, auto: unknown) => t.post(who, { rolling: { auto } })
    const both = { characterIds: [ANA_CHARACTER, BEN_CHARACTER] }

    it('keeps each player\'s own choice, and tells nobody else of it, the GM included', async () => {
      const t = await table()
      const before = await t.view(BEN)
      expect(before.autoRoll).toBe(false)
      expect((await set(t, ANA, true)).body.autoRoll).toBe(true)
      expect((await t.view(ANA)).autoRoll).toBe(true)
      for (const who of [GM, BEN]) {
        const view = await t.view(who)
        expect(view.autoRoll).toBe(false)
        expect(view.lastChange).toEqual(before.lastChange)
        expect(await t.log(who)).toEqual([])
      }
      // It is the caller's own, whatever else the request says.
      await t.post(BEN, { rolling: { auto: true, memberId: ANA, playerId: ANA }, ownerId: ANA })
      expect(t.w.states.get(`${GM}/${G1}`)!.autoRoll).toEqual([ANA, BEN])
      await set(t, ANA, false)
      expect(t.w.states.get(`${GM}/${G1}`)!.autoRoll).toEqual([BEN])
      expect((await set(t, ANA, 'yes')).status).toBe(400)
      expect((await set(t, EVE, true)).status).toBe(404)
    })

    it('rolls for whoever chose it and asks the rest, in one change', async () => {
      const t = await table()
      here(t, ANA, BEN)
      await set(t, ANA, true)
      const { rev } = await t.view(GM)
      dice(t.w, [20, DC])
      const body = await t.ok(GM, { do: 'call', call: { label: LABEL, attribute: 'Might', skill: '', kind: 'group', dc: DC, ...both } })
      expect(body.rev).toBe(rev + 1)
      expect(body.calls.called[0].seats).toMatchObject([{ who: 'Ash', result: { total: DC + 2 } }, { who: 'Bryn' }])
      expect(body.calls.called[0].seats[1].result).toBeUndefined()
      expect((await t.view(ANA)).calls.prompts).toEqual([])
      expect((await t.view(BEN)).calls.prompts).toHaveLength(1)
      // Everyone watches it land, and nobody's hand is taken for having thrown it.
      for (const who of [GM, ANA, BEN]) expect((await t.view(who)).throws).toMatchObject([{ mine: false, total: DC + 2, label: 'Might' }])
      // Once: neither page of theirs can roll it again.
      expect((await t.check(ANA, { do: 'roll', n: body.calls.called[0].n, characterId: ANA_CHARACTER })).status).toBe(400)
      expect(await cards(t, ANA)).toHaveLength(1)
    })

    it('never tells players more than a roll they made themselves', async () => {
      for (const over of [{}, { secret: true }]) {
        const t = await table()
        here(t, ANA, BEN)
        await set(t, ANA, true)
        dice(t.w, [20, DC - 2])
        await t.call(over)
        const said = (await Promise.all([ANA, BEN].flatMap(who => [t.view(who), t.log(who)]))).map(x => JSON.stringify(x)).join('\n')
        neverSaid(said)
        expect(said).not.toMatch(/"target"/)
        if ('secret' in over) expect(said).not.toMatch(/"(degree|tone|results)"/)
        expect((await cards(t, BEN))[0]).toMatchObject({ who: 'Ash', total: DC })
      }
    })

    it('rolls for everyone who chose it, and settles the group for the GM alone', async () => {
      const t = await table()
      here(t, ANA, BEN)
      await set(t, ANA, true)
      await set(t, BEN, true)
      dice(t.w, [20, 15], [20, 2])
      await t.call({ kind: 'group', ...both })
      expect((await t.view(BEN)).throws).toHaveLength(2)
      expect((await t.log(GM)).at(-1)).toMatchObject({ text: `${LABEL}: 1 of 2 succeeded, so the group succeeds`, gmOnly: true })
      expect(JSON.stringify(await t.log(BEN))).not.toContain('succeed')
      expect((await t.view(GM)).calls.called[0].group.done).toBe(true)
    })

    it('leaves the check waiting for a player who isn\'t at the table, and the GM can roll for them', async () => {
      const t = await table()
      here(t, BEN)
      await set(t, ANA, true)
      const n = await t.call()
      expect((await t.view(GM)).calls.called[0].seats[0].result).toBeUndefined()
      expect((await t.view(ANA)).calls.prompts).toHaveLength(1)
      dice(t.w, [20, 10])
      await t.ok(GM, { do: 'roll', n, characterId: ANA_CHARACTER })
      expect((await t.view(GM)).calls.called[0].seats[0].result.total).toBe(12)
    })

    it('asks when the skill is left for the player to pick', async () => {
      const t = await table()
      here(t, ANA)
      await set(t, ANA, true)
      await t.call({ skill: null })
      expect((await t.view(ANA)).calls.prompts).toMatchObject([{ skill: null }])
      expect((await t.view(ANA)).throws).toEqual([])
    })

    it('takes what the character carries into account, and gives the tokens a result earns', async () => {
      const t = await table()
      here(t, ANA)
      await set(t, ANA, true)
      await t.post(GM, { character: { id: ANA_CHARACTER, set: { wounds: ['Might'] } } })
      const had = held(await t.view(ANA)).white
      dice(t.w, [20, 20], [core.plunderDice[0], 1])
      await t.call()
      expect(held(await t.view(ANA)).white).toBe(had + 1)
      expect((await cards(t, ANA))[0].dice).toHaveLength(2)
    })

    it('calls for the sheet\'s own rolls, weighed on by the Wounds to their Attribute', async () => {
      const t = await table()
      const { name, attribute } = roller.table.rolls[1]
      await t.post(GM, { character: { id: ANA_CHARACTER, set: { wounds: [attribute] } } })
      const n = await t.call({ attribute: name })
      expect((await t.view(ANA)).calls.prompts).toMatchObject([{ attribute: name, skill: '', downs: 1 }])
      dice(t.w, [20, 10], [core.plunderDice[0], 1])
      await t.ok(ANA, { do: 'roll', n, characterId: ANA_CHARACTER })
      // Ash has a Spirit of 1.
      expect((await cards(t, ANA))[0]).toMatchObject({ what: name, added: [{ label: name, value: 1 }], total: 10 })
    })

    it('may be chosen between sessions, when nobody can call, and is kept through the adventure\'s steps', async () => {
      const t = await table()
      here(t, ANA)
      expect((await t.w.call('POST', `/games/${G1}/live/pause`, GM, { rev: (await t.view(GM)).rev })).status).toBe(200)
      expect((await set(t, ANA, true)).status).toBe(200)
      expect((await t.check(GM, { do: 'call', call: { attribute: 'Might', skill: '', dc: DC, characterIds: [ANA_CHARACTER] } })).status).toBe(400)
      await resume(t.w, (await t.view(GM)).rev)
      expect((await t.view(ANA)).autoRoll).toBe(true)
      expect((await t.w.call('POST', `/games/${G1}/live/end`, GM, { rev: (await t.view(GM)).rev })).status).toBe(200)
      expect((await t.view(ANA)).autoRoll).toBe(true)
    })

    it('goes with a player who leaves', async () => {
      const t = await table()
      await set(t, ANA, true)
      await t.w.call('DELETE', `/games/${G1}/members/${t.w.profiles[ANA].playerId}`, ANA)
      expect(t.w.states.get(`${GM}/${G1}`)!.autoRoll).toEqual([])
    })
  })

  it('puts a check away while the adventure is paused, and asks again once it resumes (VTTER-230)', async () => {
    const t = await table()
    const n = await t.call()
    const { rev } = await t.view(GM)
    expect((await t.w.call('POST', `/games/${G1}/live/pause`, GM, { rev })).status).toBe(200)
    for (const who of [GM, ANA]) expect(await t.view(who)).not.toHaveProperty('calls')
    expect((await t.check(ANA, { do: 'roll', n, characterId: ANA_CHARACTER })).status).toBe(403)
    expect((await t.check(ANA, { do: 'free', characterId: ANA_CHARACTER, attribute: 'Might', skill: '' })).status).toBe(403)
    expect((await t.check(GM, { do: 'cancel', n })).status).toBe(400)
    expect((await resume(t.w, (await t.view(GM)).rev)).status).toBe(200)
    expect((await t.view(ANA)).calls.prompts).toMatchObject([{ n }])
  })
})
