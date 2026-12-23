// An adventure's own prompts (VTTER-231): when each shows, who is sent it, and that a player never learns of the rest. The
// route tests play the built-in adventure; the rest use prompts made up here.
import { beforeEach, describe, expect, it } from 'vitest'
import { parseAdventure, type AdventurePrompt } from '../src/adventure.ts'
import { BUILT_IN_IDS, findBuiltIn } from '../src/built-in.ts'
import { fightRulesOf } from '../src/fight.ts'
import { gameDecl } from '../../app/src/engine/gameset/load.ts'
import { activePrompts, promptsView, promptTags } from '../src/prompts.ts'
import { ANA, ANA_CHARACTER, BEN, G1, GM, world } from './live-world.ts'

const builtIn = findBuiltIn('pocketwarden')!
const prompt = (id: string) => builtIn.prompts!.find(p => p.id === id)!
const BOSS = 'pocketwarden'

let w: ReturnType<typeof world>
beforeEach(() => { w = world(); w.deps.live!.rng = () => 0.4 })
const read = async (who: string) => (await w.call('GET', `/games/${G1}/live`, who)).body
const ok = async (body: object) => {
  const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: (await read(GM)).rev, ...body })
  expect(r.status, r.text).toBe(200)
  return r.body
}
const titles = async (who: string) => ((await read(who)).prompts ?? []).map((p: { title: string }) => p.title)
const start = (scene: string, foe = BOSS) => ok({ stage: { sceneId: scene } }).then(() => ok({ fight: { do: 'start', foes: [{ id: foe, count: 1 }] } }))
const condition = (entity: string, name: string, on = true) => ok({ fight: { do: 'condition', entity, condition: name, on } })
/** Reaches into the stored fight, to put it where a test starts from. */
const fightState = () => w.states.get(`${GM}/${G1}`)!.fight!.state
const setBoss = (values: object) => Object.assign(fightState().entities.find(e => e.id === BOSS)!.values, values)

describe('at the table', () => {
  it('shows none before a fight, and only to the GM what is the GM\'s', async () => {
    await ok({ stage: { sceneId: 'the-hearth' } })
    expect((await read(GM)).prompts).toBeUndefined()
    await start('the-hearth')
    expect(await titles(GM)).toContain(prompt('upend-him').title)
    for (const who of [ANA, BEN]) expect((await read(who)).prompts).toBeUndefined()
  })

  it('tells a pocketed character\'s player, and nobody else\'s, and marks the token for all', async () => {
    await start('the-hearth')
    await condition(ANA_CHARACTER, 'pocketed')
    const p = prompt('inside-a-pocket')
    expect((await read(ANA)).prompts).toEqual([{ key: p.id, title: p.title, text: p.text, who: ['Ash'] }])
    expect((await read(BEN)).prompts).toBeUndefined()
    expect((await read(GM)).prompts).toContainEqual({ key: p.id, title: p.title, text: p.text, who: ['Ash'], seenBy: 'character' })
    for (const who of [GM, ANA, BEN]) {
      const pieces = (await read(who)).pieces as { id: string; tags?: string[] }[]
      expect(pieces.filter(x => x.tags).map(x => [x.id, x.tags])).toEqual([[`c:${ANA_CHARACTER}`, [p.mark]]])
    }
    await condition(ANA_CHARACTER, 'pocketed', false)
    expect((await read(ANA)).prompts).toBeUndefined()
  })

  it('announces the phase change to everyone at half Grit, and the words to read to the GM alone', async () => {
    await start('the-hearth')
    const half = Math.floor(builtIn.enemies.find(e => e.id === BOSS)!.grit as number / 2)
    await ok({ fight: { do: 'correct', entity: BOSS, property: 'grit', value: half + 1 } })
    expect(await titles(ANA)).toEqual([])
    await ok({ fight: { do: 'correct', entity: BOSS, property: 'grit', value: half } })
    for (const who of [ANA, BEN]) expect(await titles(who)).toEqual([prompt('inside-out').title])
    expect(await titles(GM)).toEqual(expect.arrayContaining([prompt('inside-out').title, prompt('inside-out-gm').title]))
  })

  it('shows the big attack face up until it lands', async () => {
    await start('the-hearth')
    setBoss({ phase: 2, bigState: 'shown' })
    expect(await titles(ANA)).toContain(prompt('big-attack-coming').title)
    setBoss({ bigState: 'ready' })
    expect(await titles(ANA)).not.toContain(prompt('big-attack-coming').title)
    expect(await titles(GM)).toContain(prompt('big-attack-lands').title)
  })

  it('swaps the counter for the next step as he goes down and is shaken', async () => {
    await start('the-hearth')
    await condition(BOSS, 'prone')
    expect(await titles(GM)).toContain(prompt('shake-him').title)
    expect(await titles(GM)).not.toContain(prompt('upend-him').title)
    await condition(BOSS, 'emptied')
    await ok({ fight: { do: 'set', game: 'heartOut', value: true } })
    expect(await titles(GM)).toEqual(expect.arrayContaining([prompt('pockets-emptied').title, prompt('the-heart-is-out').title]))
    expect(await titles(GM)).not.toContain(prompt('shake-him').title)
    expect(await titles(ANA)).toEqual([])
  })

  it('brings the hail back every round once the track is full, and never tells a player', async () => {
    await start('the-hearth')
    const { from } = prompt('hail-through-the-roof').when.counter!
    await ok({ counter: { id: 'drift', value: from - 1 } })
    expect(await titles(GM)).not.toContain(prompt('hail-through-the-roof').title)
    await ok({ counter: { id: 'drift', value: from } })
    const key = async () => (await read(GM)).prompts.find((p: { title: string }) => p.title === prompt('hail-through-the-roof').title).key
    const first = await key()
    fightState().turn.round++
    expect(await key()).not.toBe(first)
    expect(await titles(ANA)).toEqual([])
  })

  it('reminds the GM of the second Hollis from round 3', async () => {
    await start('the-hearth')
    expect(await titles(GM)).not.toContain(prompt('second-hollis').title)
    fightState().turn.round = 3
    expect(await titles(GM)).toContain(prompt('second-hollis').title)
  })

  it('shows the hall\'s broken rules only there, until the Mistmimic is out', async () => {
    await start('forge-corridor', 'mistmimic')
    expect(await titles(GM)).toEqual([prompt('hall-broken-rules').title])
    fightState().entities.find(e => e.row === 'mistmimic')!.inPlay = false
    expect((await read(GM)).prompts).toBeUndefined()
  })

  it('shows none of a fight\'s once it is over', async () => {
    await start('the-hearth')
    fightState().over = { winner: null } as never
    expect((await read(GM)).prompts).toBeUndefined()
  })
})

describe('a prompt outside a fight', () => {
  const made: AdventurePrompt[] = [
    { id: 'rain', title: 'It rains', text: 'Everyone is wet.', to: 'everyone', when: { scene: 'pier', counter: { id: 'storm', from: 2 } } },
    { id: 'foe', title: 'Never', text: 'No fight.', when: { foe: { id: 'rat' } } },
  ]
  const state = (sceneId: string, storm: number) => ({ stage: { sceneId, mapId: null, rev: 0 }, characters: {}, story: { counters: { storm } } }) as never

  it('needs only its scene and counter, in a GameSet with no fights too', () => {
    for (const set of ['emberreach', 'fissionbreak']) {
      expect(activePrompts(made, set, state('pier', 2)).map(a => a.key)).toEqual(['rain'])
      expect(activePrompts(made, set, state('pier', 1))).toEqual([])
      expect(activePrompts(made, set, state('inn', 2))).toEqual([])
    }
    expect(promptsView(activePrompts(made, 'fissionbreak', state('pier', 2)), [], false, 'x')).toEqual([{ key: 'rain', title: 'It rains', text: 'Everyone is wet.' }])
    expect(promptTags(activePrompts(made, 'fissionbreak', state('pier', 2)))).toEqual({})
  })
})

describe('a prompt that names something its game lacks', () => {
  it('never shows, and breaks nothing', async () => {
    await start('the-hearth')
    const state = w.states.get(`${GM}/${G1}`)!
    const about = (when: AdventurePrompt['when']) => activePrompts([{ id: 'x', title: 'X', text: 'X', when }], 'emberreach', state)
    expect(about({ foe: { id: BOSS } })).toHaveLength(1)
    expect(about({ foe: { id: BOSS, is: { nothing: 1 } } })).toEqual([])
    expect(about({ foe: { id: BOSS, has: 'nothing' } })).toEqual([])
    expect(about({ game: { nothing: true } })).toEqual([])
    expect(about({ game: { constructor: true } })).toEqual([])
    expect(about({ character: { has: 'nothing' } })).toEqual([])
  })
})

describe('writing one', () => {
  const save = (over: object) => parseAdventure({ title: 'A', prompts: [{ id: 'one', title: 'One', text: 'Do it.', when: { round: 2 }, ...over }] }).prompts

  it('keeps what it knows and drops the rest', () => {
    expect(save({ secret: 'x', when: { round: 2, other: 1 } })).toEqual([{ id: 'one', title: 'One', text: 'Do it.', when: { round: 2 } }])
    expect(parseAdventure({ title: 'A' }).prompts).toBeUndefined()
  })

  it.each([
    ['an audience it doesn\'t know', { to: 'gm' }],
    ['an audience by character with no character named', { to: 'character' }],
    ['a mark with no character named', { mark: 'Held' }],
    ['nothing to show it by', { when: {} }],
    ['a value that is no value', { when: { game: { x: {} } } }],
    ['a name that is no name', { when: { foe: { id: 'rat', has: '__proto__' } } }],
    ['every round as something else', { when: { everyRound: 'yes' } }],
    ['no text', { text: '' }],
  ])('refuses %s', (_, over) => expect(() => save(over)).toThrow())
})

describe.each(BUILT_IN_IDS)('the prompts of the built-in %s', id => {
  const a = findBuiltIn(id)!
  it('survive a save, and name only what the adventure and its GameSet have', () => {
    expect(parseAdventure({ ...a, visibility: 'private' }).prompts).toEqual(a.prompts)
    const rules = fightRulesOf(a.gameSet)!
    const foes = rules.engine.tables[rules.def.foes.table]!
    for (const { id, when } of a.prompts ?? []) {
      if (when.scene) expect(a.scenes.map(s => s.id), id).toContain(when.scene)
      if (when.counter) expect(a.counters!.find(c => c.id === when.counter!.id)!.max, id).toBeGreaterThanOrEqual(when.counter.from)
      if (when.foe) expect(a.enemies.map(e => e.id), id).toContain(when.foe.id)
      for (const c of [when.foe?.has, when.foe?.lacks, when.character?.has]) if (c) expect(Object.keys(rules.engine.conditions), id).toContain(c)
      for (const p of Object.keys(when.foe?.is ?? {})) expect(Object.keys(foes.properties ?? {}), id).toContain(p)
      for (const p of Object.keys(when.game ?? {})) expect(gameDecl(rules.engine, p), id).toBeDefined()
    }
  })

  it('tell a player no target number', () => {
    for (const p of a.prompts ?? []) if (p.to) expect(`${p.title} ${p.text}`, p.id).not.toMatch(/\bDC\b/)
  })
})
