// Home's list of Games (VTTER-320): where each one stands now, and only what its members may know.
import { describe, expect, it } from 'vitest'
import type { PlayStatus } from '../src/play.ts'
import { ANA, ANA_CHARACTER, BEN, EVE, G1, G2, GM, world } from './live-world.ts'
import { playing } from './playing.ts'

const NOW = '/games?now=1'

function table(status: PlayStatus, slides?: { ids: string[]; at: number; shown: boolean }) {
  const w = world()
  const state = playing(status)
  w.states.set(`${GM}/${G1}`, { ...state, stage: { ...state.stage, sceneId: 'arrival', ...(slides ? { slides } : {}) } })
  const at = new Map<string, string>()
  w.deps.presence = {
    beat: async () => {},
    presenceOf: async ids => Object.fromEntries(ids.filter(id => at.has(id)).map(id => [id, { gameId: at.get(id)!, seenAt: Date.now() }])),
  }
  const read = async (who: string) => (await w.call('GET', NOW, who)).body.games[0]
  return { ...w, at, read }
}

describe('GET /games?now=1', () => {
  it('says a Game is running, who else is at the table, and the character you brought', async () => {
    const w = table('running')
    w.at.set(GM, G1).set(ANA, G1).set(BEN, G2)
    expect(await w.read(ANA)).toMatchObject({
      id: G1, role: 'player', gameSet: 'emberreach',
      // Not Ana, who asked, and not Ben, who is somewhere else.
      now: { status: 'running', pausedAt: null, characterId: ANA_CHARACTER, online: [{ displayName: 'gm' }], image: false },
    })
    expect((await w.read(GM)).now).toMatchObject({ characterId: null, online: [{ displayName: 'ana' }] })
  })

  it('never sends a Cognito id, a scene or a slide', async () => {
    const w = table('running', { ids: ['secret-slide'], at: 0, shown: true })
    w.at.set(GM, G1).set(BEN, G1)
    const { text } = await w.call('GET', NOW, ANA)
    for (const hidden of [GM, ANA, BEN, 'arrival', 'secret-slide']) expect(text).not.toContain(hidden)
  })

  it('tells a player of an image only once the GM shows it', async () => {
    const waiting = table('running', { ids: ['a'], at: 0, shown: false })
    expect((await waiting.read(ANA)).now.image).toBe(false)
    expect((await waiting.read(GM)).now.image).toBe(true)
    expect((await table('running', { ids: ['a'], at: 0, shown: true }).read(ANA)).now.image).toBe(true)
  })

  it('remembers when the GM paused it, and says nobody is at the table then', async () => {
    const w = table('running')
    w.at.set(BEN, G1)
    const { body } = await w.call('GET', `/games/${G1}/live`, GM)
    expect((await w.call('POST', `/games/${G1}/live/pause`, GM, { rev: body.rev })).status).toBe(200)
    const { now } = await w.read(ANA)
    expect(now).toMatchObject({ status: 'paused', online: [] })
    expect(Date.now() - Date.parse(now.pausedAt)).toBeLessThan(60_000)
  })

  it('has a Game nobody opened yet as new, and one paused before the time was kept with none', async () => {
    const w = table('paused')
    expect((await w.read(ANA)).now).toMatchObject({ status: 'paused', pausedAt: null })
    w.states.clear()
    expect((await w.read(ANA)).now.status).toBe('new')
  })

  it('leaves the plain list as it was, and shows someone else nothing', async () => {
    const w = table('running')
    expect((await w.call('GET', '/games', ANA)).body.games[0]).not.toHaveProperty('now')
    expect((await w.call('GET', NOW, EVE)).body.games).toEqual([])
  })
})
