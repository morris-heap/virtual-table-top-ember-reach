// Running an adventure scene by scene at the live table (VTTER-156): any move the GM makes, what a scene's end does, and what a
// player is never sent. Scenes and counters come from the adventure's own file, what lasts a scene from the GameSet.
import { beforeEach, describe, expect, it } from 'vitest'
import data from '../../data/adventure.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import rules from '../../data/gamesets/emberreach/adventure.json'
import { libraryOf } from '../../app/src/engine/library.ts'
import { DEFAULT_GAMESET } from '../src/live-props.ts'
import { ANA, ANA_CHARACTER, BEN, EVE, G1, GM, world } from './live-world.ts'

const { scenes } = pocketwarden
const counter = pocketwarden.counters[0]
const [lasts] = rules.sceneEnd.clears.conditions
const secret = { title: 'The smugglers of Gull Steps', readAloud: 'Lanterns bob below the pier.', gmNotes: 'Their captain is Oswin\'s cousin.' }

let w: ReturnType<typeof world>
beforeEach(() => { w = world(); w.deps.live!.rng = () => 0.5 })
const read = async (who: string) => (await w.call('GET', `/games/${G1}/live`, who)).body
const change = async (who: string, body: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await read(GM)).rev, ...body })
const ok = async (body: object) => {
  const r = await change(GM, body)
  expect(r.status, r.text).toBe(200)
  return r.body
}
const go = (sceneId: string, end = false) => ok({ stage: { sceneId, ...(end ? { end } : {}) } })
const end = () => ok({ scene: { do: 'end' } })
const open = (more: object = {}) => ok({ scene: { do: 'open', ...secret, ...more } })
const drift = async () => (await read(GM)).counters[0].value
const conditions = async () => (await read(ANA)).characters.find((c: { characterId: string }) => c.characterId === ANA_CHARACTER).state.conditions
const fight = { fight: { do: 'start', foes: [{ id: 'grubbin', count: 1 }], setup: {} } }

describe('moving through the scenes', () => {
  it('steps through every scene, and everyone is told the stage changed', async () => {
    let rev = 0
    for (const s of scenes) {
      const gm = await go(s.id, true)
      expect(gm.stage.sceneId).toBe(s.id)
      const player = await read(ANA)
      expect(player.stage.rev).toBeGreaterThan(rev)
      rev = player.stage.rev
      expect(w.nudges).toContainEqual({ gameId: G1, memberIds: expect.arrayContaining([ANA, BEN]), message: { type: 'changed', rev } })
    }
    // Every scene but the one the table is in has ended.
    expect(await drift()).toBe((scenes.length - 1) * counter.sceneEnd)
  })

  it('jumps anywhere, opens an improvised scene and comes back, refusing nothing', async () => {
    await go(scenes[4].id)
    await go(scenes[1].id)
    const off = await open()
    expect(off.improvised).toEqual([{ id: off.stage.sceneId, ...secret, after: scenes[1].id }])
    expect(off.stage.map).toBe(false)
    expect((await read(ANA)).stage.rev).toBe(off.stage.rev)
    // Another improvised one still knows where the story was left.
    const second = await open({ title: 'And another' })
    expect(second.improvised[1].after).toBe(scenes[1].id)
    expect((await go(off.stage.sceneId)).stage.sceneId).toBe(off.stage.sceneId)
    expect((await go(scenes[2].id)).stage.sceneId).toBe(scenes[2].id)
    expect((await change(GM, { stage: { sceneId: '~999' } })).status).toBe(400)
  })
})

describe('the end of a scene', () => {
  it('takes away what lasts a scene, moves the counter once and keeps everything else', async () => {
    await go(scenes[0].id)
    await ok({ character: { id: ANA_CHARACTER, set: { conditions: [lasts, 'prone'], grit: 2 } } })
    const before = (await read(ANA)).characters
    const view = await end()
    expect(await conditions()).toEqual(['prone'])
    expect(view.characters[0].state).toMatchObject({ grit: 2, chips: before[0].state.chips })
    expect(view).toMatchObject({ sceneEnded: true, stage: { sceneId: scenes[0].id } })
    expect(await drift()).toBe(counter.sceneEnd)
    expect((await change(GM, { scene: { do: 'end' } })).status).toBe(400)
    // Moving on from an ended scene doesn't end it twice, and neither does coming back to it.
    expect((await go(scenes[1].id, true)).sceneEnded).toBe(false)
    expect(await drift()).toBe(counter.sceneEnd)
    await go(scenes[0].id)
    await end()
    expect(await drift()).toBe(counter.sceneEnd)
  })

  it('comes with a move only when the GM asks', async () => {
    await go(scenes[0].id)
    await ok({ character: { id: ANA_CHARACTER, set: { conditions: [lasts] } } })
    await go(scenes[1].id)
    expect([await conditions(), await drift()]).toEqual([[lasts], 0])
    await go(scenes[2].id, true)
    expect([await conditions(), await drift()]).toEqual([[], counter.sceneEnd])
  })

  it('counts an improvised scene too', async () => {
    await go(scenes[0].id)
    await open({ end: true })
    await end()
    expect(await drift()).toBe(2 * counter.sceneEnd)
  })

  it('ends a fight left in it, and a rest can then be offered', async () => {
    await go(scenes[0].id)
    await ok(fight)
    const view = await end()
    expect(view.fight).toBeNull()
    expect(w.logLines()).toEqual(expect.arrayContaining(['The fight ended', 'The scene ended']))
    expect((await ok({ rest: { do: 'offer', id: 'short' } })).rest).toBeDefined()
    expect((await go(scenes[1].id)).rest).toBeUndefined()
  })

  it('needs a scene to end', async () => {
    expect((await change(GM, { scene: { do: 'end' } })).status).toBe(400)
  })

  it('leaves a fight running when the GM moves on without ending the scene', async () => {
    await go(scenes[0].id)
    await ok(fight)
    expect((await go(scenes[1].id)).fight).not.toBeNull()
  })
})

describe('an improvised scene', () => {
  it('can be reworded and, once left, deleted', async () => {
    const id = (await open()).stage.sceneId
    const said = (await read(ANA)).lastChange
    expect((await ok({ scene: { do: 'edit', id, title: 'New', readAloud: '', gmNotes: 'x' } })).improvised[0]).toMatchObject({ title: 'New', readAloud: '', gmNotes: 'x' })
    expect((await read(ANA)).lastChange).toEqual(said)
    expect((await change(GM, { scene: { do: 'remove', id } })).status).toBe(400)
    await go(scenes[0].id)
    expect((await ok({ scene: { do: 'remove', id } })).improvised).toEqual([])
    expect((await change(GM, { scene: { do: 'edit', id, ...secret } })).status).toBe(400)
  })

  it('needs a title and keeps to its limits', async () => {
    const { limits } = data
    for (const bad of [{ title: '' }, { title: 'x'.repeat(limits.titleMax + 1) }, { readAloud: 'x'.repeat(limits.readAloudMax + 1) }, { gmNotes: 'x'.repeat(limits.gmNotesMax + 1) }, { end: 'yes' }]) {
      expect((await change(GM, { scene: { do: 'open', ...secret, ...bad } })).status).toBe(400)
    }
    for (let i = 0; i < limits.maxImprovisedScenes; i++) await open()
    expect((await change(GM, { scene: { do: 'open', ...secret } })).status).toBe(400)
  })

  it('has nobody written in it, and takes foes from the adventure or the bestiary', async () => {
    const off = await open()
    expect([off.people, off.fightSetup.scene]).toEqual([[], []])
    const ready = libraryOf(DEFAULT_GAMESET)!.enemies.entries.find(e => !pocketwarden.enemies.some(x => x.id === e.id))!
    const view = await ok({ fight: { do: 'start', foes: [{ id: 'grubbin', count: 1 }, { id: ready.id, count: 2 }], setup: {} } })
    const foes = view.fight.entities.filter((e: { side: string }) => e.side === view.fight.sides[1]).map((e: { name: string }) => e.name)
    expect(foes).toHaveLength(3)
    expect(foes.filter((n: string) => n.startsWith(ready.name))).toHaveLength(2)
    await ok({ fight: { do: 'end' } })
    expect((await change(GM, { fight: { do: 'start', foes: [{ id: 'nobody', count: 1 }], setup: {} } })).status).toBe(400)
  })
})

describe('who may do it, and who learns of it', () => {
  it('is the GM\'s alone', async () => {
    const id = (await open()).stage.sceneId
    for (const scene of [{ do: 'end' }, { do: 'open', ...secret }, { do: 'edit', id, ...secret }, { do: 'remove', id }]) {
      expect((await change(ANA, { scene })).status).toBe(403)
      expect((await change(EVE, { scene })).status).toBe(404)
    }
    expect((await change(ANA, { stage: { sceneId: scenes[0].id, end: true } })).status).toBe(403)
    expect((await change(GM, { scene: { do: 'skip' } })).status).toBe(400)
  })

  it('never sends a player a scene\'s title, text, notes or id, written or improvised', async () => {
    for (const s of scenes) await go(s.id, true)
    const id = (await open({ end: true })).stage.sceneId
    await ok({ scene: { do: 'edit', id, ...secret, title: 'The other smugglers' } })
    await end()
    for (const who of [ANA, BEN]) {
      const live = await w.call('GET', `/games/${G1}/live`, who)
      const log = await w.call('GET', `/games/${G1}/log`, who)
      expect(live.body).not.toHaveProperty('improvised')
      expect(live.body).not.toHaveProperty('sceneEnded')
      expect(live.body).not.toHaveProperty('counters')
      expect(live.body.stage).not.toHaveProperty('sceneId')
      const game = await w.call('GET', `/games/${G1}`, who)
      expect([live.status, log.status, game.status]).toEqual([200, 200, 200])
      expect(game.body.adventureContent).toBeNull()
      // The adventure's own title and summary are for everyone, and a scene may share its title.
      const { adventureInfo: _public, ...rest } = game.body
      for (const text of [live.text, log.text, JSON.stringify(rest)]) {
        // As JSON writes them, so a quote or a new line in one can't hide it.
        for (const s of scenes) for (const part of [s.title, s.readAloud, s.gmNotes]) expect(text).not.toContain(JSON.stringify(part).slice(1, -1))
      }
      for (const text of [live.text, log.text]) {
        for (const s of scenes) expect(text).not.toContain(s.id)
        for (const part of ['smugglers', secret.readAloud, 'cousin', counter.label, `"${id}"`, GM]) expect(text).not.toContain(part)
      }
    }
    // The GM's own page does get them.
    expect((await w.call('GET', `/games/${G1}/live`, GM)).text).toContain(secret.readAloud)
  })

  it('waits for the adventure to be under way', async () => {
    w = world({ status: 'new' })
    expect((await change(GM, { scene: { do: 'open', ...secret } })).status).toBe(400)
    // Setting the first scene up ends nothing.
    await go(scenes[0].id)
    await go(scenes[1].id, true)
    expect(await drift()).toBe(0)
  })

  it('starts the next run of the adventure without them', async () => {
    await open()
    const { rev } = await read(GM)
    const over = await w.call('POST', `/games/${G1}/live/end`, GM, { rev })
    expect(over.status, over.text).toBe(200)
    expect(over.body.live.improvised).toEqual([])
  })
})
