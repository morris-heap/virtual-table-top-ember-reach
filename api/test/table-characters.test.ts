// What the table sees of a character, and the GM's look at the players' view (VTTER-233, ADR 0025): any member reads the sheet
// and portrait of a character at their table and of no other, never its owner's Cognito id or what the GameSet's sheet keeps
// private, and `?as=player` answers the GM exactly as it answers a player.
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { describe, expect, it } from 'vitest'
import { LocalPortraitStore } from '../src/portrait-local.ts'
import { PORTRAIT } from '../src/portrait.ts'
import { S3PortraitStore } from '../src/portrait-store.ts'
import { readSheetDefinition, registerSheetDefinition, sheetDefinition } from '../src/sheet-definition.ts'
import { sharedSheet, type CharacterRecord } from '../src/sheet.ts'
import { ANA, ANA_CHARACTER, BEN, BEN_CHARACTER, EVE, G1, G2, GM, world } from './live-world.ts'
import { MemoryPortraits } from './portraits-helper.ts'

const SUBS = [GM, ANA, BEN, EVE]
const privateField = sheetDefinition().fields.find(f => f.private)!

function table() {
  const w = world()
  const portraits = new MemoryPortraits()
  w.deps.portraits = portraits
  const rec = w.characters.get(`${ANA}/${ANA_CHARACTER}`)!
  w.characters.set(`${ANA}/${ANA_CHARACTER}`, {
    ...rec, [privateField.id]: 'my secret', carried: { chips: 1 }, lastWriteBack: { game: 'x', at: 'y', changes: [] }, writeBacks: ['k'],
  } as unknown as CharacterRecord)
  const sheet = (who: string, id = ANA_CHARACTER, game = G1) => w.call('GET', `/games/${game}/characters/${id}`, who)
  const face = (who: string, id = ANA_CHARACTER, game = G1) => w.call('GET', `/games/${game}/characters/${id}/portrait`, who)
  return { ...w, portraits, sheet, face }
}

describe('GET /games/:id/characters/:characterId', () => {
  it('gives every member the sheet, built field by field, with no Cognito id', async () => {
    const w = table()
    const allowed = ['id', 'name', 'level', 'gameSet', 'rulesVersion', ...sheetDefinition().fields.map(f => f.id)]
    for (const who of [GM, ANA, BEN]) {
      const r = await w.sheet(who)
      expect(r.status).toBe(200)
      expect(r.body.character).toMatchObject({ id: ANA_CHARACTER, name: 'Ash' })
      for (const key of Object.keys(r.body.character)) expect(allowed).toContain(key)
      for (const sub of SUBS) expect(r.text).not.toContain(sub)
    }
  })

  it('keeps a private field for the owner alone, even from the GM, and says which it kept back', async () => {
    const w = table()
    const mine = await w.sheet(ANA)
    expect(mine.body).toMatchObject({ mine: true, keptBack: [] })
    expect(mine.body.character[privateField.id]).toBe('my secret')
    for (const who of [GM, BEN]) {
      const r = await w.sheet(who)
      expect(r.text).not.toContain('my secret')
      expect(r.body).toMatchObject({ mine: false, keptBack: [privateField.label] })
    }
  })

  it('is a 404 for someone outside the Game, a character that isn’t at this table, and one taken off it', async () => {
    const w = table()
    w.addGame(G2, [BEN])
    expect((await w.sheet(EVE)).status).toBe(404)
    expect((await w.sheet(BEN, ANA_CHARACTER, G2)).status).toBe(404)
    expect((await w.sheet(BEN, G1)).status).toBe(404)
    w.chosen.delete(`${ANA}/${G1}`)
    expect((await w.sheet(ANA)).status).toBe(404)
    expect((await w.face(BEN)).status).toBe(404)
  })

  it('is read-only, and answers no other path', async () => {
    const w = table()
    for (const m of ['PUT', 'POST', 'DELETE']) {
      expect((await w.call(m, `/games/${G1}/characters/${ANA_CHARACTER}`, ANA, {})).status).toBe(405)
      expect((await w.call(m, `/games/${G1}/characters/${ANA_CHARACTER}/portrait`, ANA, {})).status).toBe(405)
    }
    for (const path of ['characters', `characters/${ANA_CHARACTER}/other`, `characters/${ANA_CHARACTER}/portrait/x`]) {
      expect((await w.call('GET', `/games/${G1}/${path}`, GM)).status, path).toBe(404)
    }
  })

  it('follows the sheet of whichever GameSet the character is of', () => {
    const undo = registerSheetDefinition(readSheetDefinition('plain', {
      rulesVersion: '1', levels: { min: 1, max: 1 },
      fields: [{ id: 'look', label: 'Look', type: 'text' }, { id: 'fear', label: 'Secret fear', type: 'text', private: true }],
    }))
    try {
      const rec = { id: 'x', ownerId: ANA, gameSet: 'plain', name: 'Rook', level: 1, rulesVersion: '1', look: 'Tall', fear: 'Bees', stray: 1 } as unknown as CharacterRecord
      expect(sharedSheet(rec, false)).toEqual({ character: { id: 'x', name: 'Rook', level: 1, gameSet: 'plain', rulesVersion: '1', look: 'Tall' }, mine: false, keptBack: ['Secret fear'] })
    } finally { undo() }
  })

  it('refuses a sheet whose one-line summary, which the whole table reads, names a private field', () => {
    const file = (extra: object) => ({ rulesVersion: '1', levels: { min: 1, max: 1 }, fields: [{ id: 'fear', label: 'Fear', type: 'text', private: true }], ...extra })
    expect(() => readSheetDefinition('plain', file({ summary: ['fear'] }))).toThrow(/private/)
    expect(() => readSheetDefinition('plain', { ...file({}), fields: [{ id: 'fear', type: 'text', private: 'yes' }] })).toThrow(/true or false/)
  })
})

describe('GET /games/:id/characters/:characterId/portrait', () => {
  it('gives members the image itself, never a link or key that holds the owner’s id', async () => {
    const w = table()
    expect((await w.face(BEN)).body).toEqual({ image: null })
    w.portraits.objects.add(`${ANA}/${ANA_CHARACTER}`)
    for (const who of [GM, ANA, BEN]) {
      const r = await w.face(who)
      expect(r.body.image).toMatch(/^data:image\//)
      for (const sub of SUBS) expect(r.text).not.toContain(sub)
    }
    expect((await w.face(EVE)).status).toBe(404)
    expect((await w.face(BEN, BEN_CHARACTER)).body).toEqual({ image: null })
  })

  it('reads the stored image, and only of a type the app stores', async () => {
    const [type] = PORTRAIT.contentTypes
    const sent: unknown[] = []
    let answer: () => unknown = () => ({ ContentType: type, Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) } })
    const s3 = { send: async (cmd: GetObjectCommand) => { sent.push(cmd.input); return answer() } } as unknown as S3Client
    const store = new S3PortraitStore(s3, 'bucket')
    expect(await store.read(ANA, 'c')).toBe(`data:${type};base64,AQID`)
    expect(sent).toEqual([{ Bucket: 'bucket', Key: `${ANA}/c` }])
    answer = () => ({ ContentType: 'text/html', Body: { transformToByteArray: async () => new Uint8Array([1]) } })
    expect(await store.read(ANA, 'c')).toBeNull()
    answer = () => { throw Object.assign(new Error('no'), { name: 'NoSuchKey' }) }
    expect(await store.read(ANA, 'c')).toBeNull()
    answer = () => { throw new Error('down') }
    await expect(store.read(ANA, 'c')).rejects.toThrow()

    const local = new LocalPortraitStore('http://localhost')
    expect(await local.read(ANA, 'c')).toBeNull()
    local.serve('PUT', `${ANA}/c`, type, Buffer.from([1, 2, 3]))
    expect(await local.read(ANA, 'c')).toBe(`data:${type};base64,AQID`)
  })
})

describe('?as=player', () => {
  const live = (w: ReturnType<typeof table>, who: string, as = '') => w.call('GET', `/games/${G1}/live${as}`, who)

  it('sends the GM what a player with no character here is sent, and nothing of the GM’s', async () => {
    const w = table()
    // A third player, who brought nobody.
    w.addGame(G1, [ANA, BEN, EVE])
    const scene = (await w.call('GET', `/games/${G1}`, GM)).body.adventureContent.scenes.find((s: { npcs?: string[] }) => s.npcs?.length)
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, stage: { sceneId: scene.id } })
    const [own, checked, player] = [await live(w, GM), await live(w, GM, '?as=player'), await live(w, EVE)]
    expect(checked.body).toEqual(player.body)
    expect(own.body.stage.sceneId).toBe(scene.id)
    for (const key of ['cast', 'counters', 'fightSetup', 'improvised']) expect(checked.body).not.toHaveProperty(key)
    expect(checked.body.stage).not.toHaveProperty('sceneId')
    expect(checked.body.canSetTable).toBe(false)
    expect(checked.body.people).toEqual([])
    expect(own.body.people.length).toBeGreaterThan(0)
  })

  it('answers the stage and portraits as a player’s too', async () => {
    const w = table()
    const scenes = (await w.call('GET', `/games/${G1}`, GM)).body.adventureContent.scenes as { id: string; stage?: { kind: string } }[]
    let rev = 0
    const kinds = new Set<string>()
    for (const s of scenes) {
      expect((await w.call('POST', `/games/${G1}/live`, GM, { rev, stage: { sceneId: s.id } })).status).toBe(200)
      rev++
      if (s.stage) kinds.add(s.stage.kind)
      for (const path of ['stage/map', 'stage/image', 'portraits']) {
        const [checked, player] = [await w.call('GET', `/games/${G1}/${path}?as=player`, GM), await w.call('GET', `/games/${G1}/${path}`, BEN)]
        expect([checked.status, checked.body], `${s.id} ${path}`).toEqual([player.status, player.body])
      }
    }
    expect(kinds).toContain('map')
  })

  it('changes nothing for a player, and never what a change is taken as', async () => {
    const w = table()
    expect((await live(w, ANA, '?as=player')).body).toEqual((await live(w, ANA)).body)
    expect((await live(w, ANA, '?as=gm')).body.canSetTable).toBe(false)
    const moved = await w.call('POST', `/games/${G1}/live?as=player`, GM, { rev: 0, character: { id: BEN_CHARACTER, set: { down: true } } })
    expect(moved.status).toBe(200)
    expect(moved.body.canSetTable).toBe(true)
    expect((await live(w, EVE, '?as=player')).status).toBe(404)
  })
})
