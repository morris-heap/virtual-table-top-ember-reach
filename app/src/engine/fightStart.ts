// Starting a fight from what stands on the stage map (VTTER-306): which enemies are in it at first, and how many more the
// scene brings that aren't on the map. Pure. The API says what stands there and who each is; every word is the GameSet's.
import type { FightBody, FightSetup } from '../api/types.ts'
import { libraryOf } from './library.ts'

type Start = Extract<FightBody, { do: 'start' }>
export type OnMap = NonNullable<FightSetup['tokens']>[number]

/** The enemies on the map the GM would mean: all but one that is out already, GM-only on the map, or on the characters' side. */
export const tickedAtFirst = (t: OnMap) => t.skip === undefined

/** How many of each foe the scene brings besides those on the map, ticked or not, so nobody is counted twice. */
export const besidesMap = (setup: Pick<FightSetup, 'scene' | 'tokens'>): FightSetup['scene'] =>
  setup.scene.map(f => ({ id: f.id, count: Math.max(0, f.count - (setup.tokens ?? []).filter(t => t.entry === f.id).length) })).filter(f => f.count > 0)

/**
 * The request that starts it. With no map up it names no tokens, and the API joins them if one goes up later. `show` also
 * shows the players the tokens it names (VTTER-352).
 */
export function startOf(setup: FightSetup, foes: Start['foes'], ticked: (t: OnMap) => boolean, chosen: Record<string, string>, show = false): Start {
  return {
    do: 'start', foes, ...(setup.tokens?.length ? { tokens: setup.tokens.filter(ticked).map(t => t.id), ...(show ? { show: true as const } : {}) } : {}), setup: chosen,
  }
}

/** The first option of each setup choice. */
export const firstChoices = (setup: Pick<FightSetup, 'setup'>) => Object.fromEntries(setup.setup.map(s => [s.game, s.options[0]?.id ?? '']))

/** The foes the GM has counted out, as the request names them. */
export const countedFoes = (counts: Record<string, number>): Start['foes'] => Object.entries(counts).filter(([, n]) => n > 0).map(([id, count]) => ({ id, count }))

/** The game's ready-made foes besides these, which can join any fight (VTTER-156). */
export const readyFoes = (gameSet: string, foes: { id: string }[]) => (libraryOf(gameSet)?.enemies.entries ?? []).filter(e => !foes.some(f => f.id === e.id))

// --- One button (VTTER-352) ---

/** Can the GM pick this one on the map? One already out can come back. One that is GM-only can't be shown, and an ally is in every fight. */
export const canPick = (t: OnMap) => t.skip === undefined || t.skip === 'out'

/** Everyone the scene brings: its enemies' tokens, how many more of each, and those the map has more of than the scene lists. */
export function sceneSide(setup: Pick<FightSetup, 'scene' | 'tokens'>) {
  const standing = (id: string) => (setup.tokens ?? []).filter(t => t.entry === id && tickedAtFirst(t))
  const crowded = setup.scene.filter(f => standing(f.id).length > f.count).map(f => ({ ...f, there: standing(f.id).length }))
  return {
    /** Which of too many the scene means is the GM's to say, so none of those are here. */
    tokens: setup.scene.filter(f => !crowded.some(c => c.id === f.id)).flatMap(f => standing(f.id).map(t => t.id)),
    foes: besidesMap(setup),
    crowded,
  }
}

/** The setup choices the GM has to make: one with a single option is made already. */
export const toChoose = (setup: Pick<FightSetup, 'setup'>) => setup.setup.filter(s => s.options.length > 1)

/** The request one press sends, or null when the GM has something to pick or choose first. */
export function atOnce(setup: FightSetup): Start | null {
  const { tokens, foes, crowded } = sceneSide(setup)
  if (crowded.length || toChoose(setup).length || !(tokens.length || foes.length)) return null
  return startOf(setup, foes, t => tokens.includes(t.id), firstChoices(setup), true)
}
