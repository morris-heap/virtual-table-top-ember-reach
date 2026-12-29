// A foe's counter at the live table (VTTER-370): the GM alone reads it and the clues to it, in what is shown, what can be put
// right, what is offered and the log, until they show the table.
import { describe, expect, it } from 'vitest'
import { findBuiltIn } from '../src/built-in.ts'
import { ANA, ANA_CHARACTER, BEN, G1, GM, world } from './live-world.ts'

const BOSS = 'pocketwarden'
const { counter, clues } = findBuiltIn(BOSS)!.enemies.find(e => e.id === BOSS)! as unknown as { counter: string; clues: string[] }

async function table() {
  const w = world()
  w.deps.live!.rng = () => 0.99 // a Triumph
  const view = async (who: string) => w.call('GET', `/games/${G1}/live`, who)
  const post = async (who: string, change: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view(GM)).body.rev, ...change })
  const send = async (who: string, change: object) => {
    const r = await post(who, change)
    expect(r.status, r.text).toBe(200)
    return r
  }
  await send(GM, { stage: { sceneId: 'the-hearth' } })
  await send(GM, { fight: { do: 'start', foes: [{ id: BOSS, count: 1 }] } })
  const turnOf = (entity: string) => { w.states.get(`${GM}/${G1}`)!.fight!.state.turn.active = entity }
  return { w, view, post, send, turnOf }
}
type Seen = { body: { fight: { correct: { label: string }[]; entities: { id: string; values: { label: string; text: string }[] }[]; can: { actions: { action: string }[] } } } }
const shown = (r: Seen) => r.body.fight.entities.find(e => e.id === BOSS)!.values.filter(v => /Clue|Counter/.test(v.label))
/** What of it a response gives away. `labels` is left out: what each action of the rules does, the same for every fight. */
const secret = (response: string) => {
  const text = JSON.stringify(JSON.parse(response), (key, value: unknown) => (key === 'labels' ? undefined : value))
  return [counter, ...clues, 'counterKnown', 'cluesFound', 'show-counter', 'Clues'].filter(s => text.includes(JSON.stringify(s).slice(1, -1)))
}

describe('a foe\'s counter at the table', () => {
  it('is the GM\'s alone, clues and all, until the GM shows it', async () => {
    const t = await table()
    t.turnOf(ANA_CHARACTER)
    const study = await t.send(ANA, { fight: { do: 'act', entity: ANA_CHARACTER, action: 'study', target: BOSS } })
    expect(secret(study.text)).toEqual([])
    for (const who of [ANA, BEN]) {
      expect(secret((await t.view(who)).text)).toEqual([])
      expect(secret((await t.w.call('GET', `/games/${G1}/log`, who)).text)).toEqual([])
    }
    const gm = await t.view(GM)
    expect(shown(gm)).toEqual([{ label: 'Clues', text: '2 / 3' }, { label: 'Counter', text: counter }])
    expect((gm as Seen).body.fight.correct.map(c => c.label)).toContain('Clues to its counter')

    // A player can neither show it nor put the clues right.
    for (const fight of [{ do: 'act', entity: BOSS, action: 'show-counter' }, { do: 'correct', entity: BOSS, property: 'cluesFound', value: 3 }]) {
      const no = await t.post(ANA, { fight })
      expect(no.status).toBeGreaterThanOrEqual(400)
      expect(secret(no.text)).toEqual([])
    }
    expect(shown(await t.view(ANA))).toEqual([])

    await t.send(GM, { fight: { do: 'act', entity: BOSS, action: 'show-counter' } })
    for (const who of [ANA, BEN]) expect(shown(await t.view(who))).toEqual([{ label: 'Counter', text: counter }])
  })

  it('lets the GM carry in the clues found before the fight', async () => {
    const t = await table()
    await t.send(GM, { fight: { do: 'correct', entity: BOSS, property: 'cluesFound', value: 3 } })
    expect(shown(await t.view(GM))[0]).toEqual({ label: 'Clues', text: '3 / 3' })
    expect(shown(await t.view(ANA))).toEqual([])
  })

  it('tells the GM alone when they have clues enough, and of the one a change of phase gives', async () => {
    const t = await table()
    const log = async (who: string) => (await t.w.call('GET', `/games/${G1}/log`, who)).text + (await t.view(who)).text
    await t.send(GM, { fight: { do: 'correct', entity: BOSS, property: 'cluesFound', value: 1 } })
    t.turnOf(ANA_CHARACTER)
    await t.send(ANA, { fight: { do: 'act', entity: ANA_CHARACTER, action: 'study', target: BOSS } })
    expect(await log(GM)).toContain('clues enough')
    for (const who of [ANA, BEN]) expect(await log(who)).not.toContain('clues enough')
  })

  it('never shows a player the adventure\'s own track of the clues', async () => {
    const t = await table()
    const track = findBuiltIn(BOSS)!.counters!.find(c => c.id === 'clues')!
    await t.send(GM, { counter: { id: track.id, value: track.max } })
    expect((await t.view(GM)).text).toContain(track.label)
    for (const who of [ANA, BEN]) {
      const text = (await t.view(who)).text + (await t.w.call('GET', `/games/${G1}/log`, who)).text
      for (const s of [track.label, ...track.notes.map(n => n.text)]) expect(text).not.toContain(s)
    }
  })

  it('lets a player read that a hit was halved, but not what stops it, and only the GM say it stopped (VTTER-371)', async () => {
    const t = await table()
    t.turnOf(ANA_CHARACTER)
    const hit = await t.send(ANA, { fight: { do: 'act', entity: ANA_CHARACTER, action: 'attack', target: BOSS } })
    expect(hit.text).toContain('"Tough"')
    for (const who of [ANA, BEN]) expect(secret((await t.view(who)).text)).toEqual([])

    // The two buttons that say it, and size him, are the GM's.
    const actions = async (who: string) => ((await t.view(who)) as Seen).body.fight.can.actions.map(a => a.action)
    for (const action of ['use-counter', 'size-up', 'size-down']) {
      expect(await actions(ANA)).not.toContain(action)
      expect((await t.post(ANA, { fight: { do: 'act', entity: BOSS, action } })).status).toBeGreaterThanOrEqual(400)
    }
    expect(await actions(GM)).toContain('use-counter')
    await t.send(GM, { fight: { do: 'act', entity: BOSS, action: 'use-counter' } })
    expect(await actions(GM)).not.toContain('use-counter')
    for (const who of [ANA, BEN]) expect(secret((await t.view(who)).text)).toEqual([])
  })
})
