// The live shared table (VTTER-87, docs/adr/0017-live-shared-table.md): pure helpers for the Game page. The API holds the
// state, checks every change and decides who may make it; these only shape what the page shows and when it re-reads.
// Numbers come from /data, so the app and the API agree.
import gameData from '../../../data/game.json'
import { apartCount, emptyValue, liveDefinition, tokenCount, type LiveProp } from '../../../api/src/live-props.ts'
import type { Game, LiveChange, LiveCharacter, LiveValue, LiveView } from '../api/types.ts'

export const LIVE = gameData.live
export { liveDefinition, tokenCount, tokenWorth, type LiveProp } from '../../../api/src/live-props.ts'

/** The page pings its socket this often, inside API Gateway's 10-minute idle timeout. */
export const PING_MS = LIVE.pingSeconds * 1000

/** A tokens value, read safely. */
export const tokensOf = (v: LiveValue | undefined): Record<string, number> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v : {}

/** What the table holds apart of a tokens property, so a page can grey out "+" once all of it is out. */
export const apartHeld = (p: LiveProp, characters: LiveCharacter[], inPot = 0) =>
  characters.reduce((n, h) => n + apartCount(p, h.state[p.id]), inPot)

/** Can this character take one more token of a colour? One held apart is limited by the table's total, the rest by the maximum. */
export function canTakeToken(p: LiveProp, character: LiveCharacter, colour: string, characters: LiveCharacter[], inPot = 0): boolean {
  if (p.apart && colour === p.apart.id) return apartHeld(p, characters, inPot) < p.apart.tableTotal
  const max = character.max[p.id]
  return max === null || max === undefined || tokenCount(p, tokensOf(character.state[p.id])) < max
}

/** The tokens with one more (or one fewer) of a colour, never below zero. */
export function stepTokens(v: Record<string, number>, colour: string, by: 1 | -1): Record<string, number> {
  return { ...v, [colour]: Math.max(0, (v[colour] ?? 0) + by) }
}

/** The character you brought to this Game, with its live state, once the table has it. */
export function myLiveCharacter(game: Pick<Game, 'members'>, live: LiveView | null): { row: LiveCharacter; name: string } | null {
  const mine = game.members.find(m => m.mine)?.character
  const row = mine && live?.characters.find(c => c.characterId === mine.id)
  return row ? { row, name: mine.name } : null
}

/**
 * One character's live values in short, for the party's rows (VTTER-233). A value held to a maximum always shows; any other
 * shows only once it is more than nothing, so a row says what matters now. `mark` is a word on its own, such as a condition.
 * What there is to show, and what it is called, is the GameSet's.
 */
export function inShort(props: LiveProp[], character: Pick<LiveCharacter, 'state' | 'max' | 'numbers'>): { id: string; label: string; text: string; mark: boolean }[] {
  const named = (p: LiveProp, id: string) => p.options.find(o => o.id === id)?.label ?? id
  const out = props.flatMap(p => {
    const value = character.state[p.id] ?? emptyValue(p)
    const max = character.max[p.id] ?? null
    const n = p.type === 'tokens' ? tokenCount(p, tokensOf(value)) : typeof value === 'number' ? value : Array.isArray(value) ? value.length : 0
    const line = (text: string, mark = false, id = p.id) => ({ id, label: p.label, text, mark })
    switch (p.type) {
      case 'count': case 'list': case 'tokens':
        return max !== null ? [line(`${n} / ${max}`)] : n ? [line(String(n))] : []
      case 'flag': return value === true ? [line(p.label, true)] : []
      case 'set': return Array.isArray(value) ? value.map(id => line(named(p, id), true, `${p.id} ${id}`)) : []
      case 'ladder': case 'choice': return typeof value === 'string' && value !== emptyValue(p) ? [line(named(p, value))] : []
    }
  })
  return [...out, ...(character.numbers ?? []).map(x => ({ id: `number ${x.label}`, label: x.label, text: String(x.value ?? '—'), mark: false }))]
}

/** What each character at the table is called. */
export const characterNames = (game: Pick<Game, 'members'>) => (id: string) => game.members.find(m => m.character?.id === id)?.character?.name ?? 'A character'

/** The live properties of the view's GameSet: the character's, then the table's. */
export const propsOf = (view: Pick<LiveView, 'gameSet'>) => liveDefinition(view.gameSet)

/**
 * The table as it will look once the API accepts these changes, so a click shows at once instead of after the round trip.
 * A change names values, never steps, so applying the ones still on their way over a fresh read gives the same table.
 * The API still checks each one; a refusal replaces this with what it holds.
 */
export function withChanges(view: LiveView, changes: LiveChange[]): LiveView {
  let next = view
  for (const c of changes) {
    // What a token action does is the API's to say (it may draw at random), so nothing shows until it answers.
    if ('tokens' in c) continue
    // So is what a fight change does: it rolls dice and runs the GameSet's rules.
    if ('fight' in c || 'undo' in c) continue
    // Who comes onto the map, and where, too.
    if ('pieces' in c) continue
    // And what dice show.
    if ('dice' in c || 'check' in c) continue
    // And what a rest gives back, or how someone feels.
    if ('rest' in c || 'cast' in c || 'scene' in c) continue
    if ('rolling' in c) next = { ...next, autoRoll: c.rolling.auto ?? next.autoRoll, autoDraw: c.rolling.draw ?? next.autoDraw }
    else if ('table' in c) next = { ...next, table: { ...next.table, ...c.table } }
    else if ('stage' in c) {
      // Without a map named, the API picks the scene's own map, so only the scene can be shown before it answers.
      const map = c.stage.mapId === undefined ? {} : { mapId: c.stage.mapId, map: c.stage.mapId !== null }
      // Another scene has its own people, who come with the answer. Those the players have seen stay met (VTTER-350).
      const met = next.people?.filter(p => p.shown || p.met).map(p => ({ ...p, shown: false, met: true, away: true })) ?? []
      const people = c.stage.sceneId === next.stage.sceneId ? {} : { people: met, sceneEnded: false }
      // An image waits for the API too: which one, and that nobody sees it yet (VTTER-223).
      const { image: _image, slides: _slides, ...stage } = next.stage
      next = { ...next, stage: { ...stage, sceneId: c.stage.sceneId, ...map }, ...people }
    } else if ('slide' in c) {
      if (next.stage.slides) next = { ...next, stage: { ...next.stage, slides: { ...next.stage.slides, ...c.slide } } }
    } else if ('counter' in c) {
      next = { ...next, counters: next.counters?.map(x => (x.id === c.counter.id ? { ...x, value: c.counter.value } : x)) }
    } else if ('person' in c) {
      const { id, shown } = c.person
      // Hidden, one met earlier is met no more.
      next = {
        ...next, people: next.people?.filter(p => p.personId !== id || shown || !p.away)
          .map(p => (p.personId === id ? { ...p, shown, met: shown && p.met } : p)),
      }
    } else if ('move' in c) {
      next = { ...next, pieces: next.pieces?.map(p => (p.id === c.move.piece ? { ...p, at: c.move.to } : p)) }
    } else if ('openable' in c) {
      const { id, do: does } = c.openable
      if (does === 'open' || does === 'shut') next = { ...next, doors: next.doors?.map(d => (d.id === id ? { ...d, open: does === 'open', can: [] } : d)) }
    } else if ('raised' in c) {
      next = { ...next, walls: next.walls?.filter(w => w.id !== c.raised.id) }
    } else if ('show' in c) {
      next = { ...next, pieces: next.pieces?.map(p => (c.show.pieces.includes(p.id) ? { ...p, shown: c.show.shown } : p)) }
    } else if ('mark' in c) {
      // Links let go of other tokens, which is the API's to work out, so only a flag shows before it answers.
      const { piece, mark, value } = c.mark
      if (typeof value !== 'boolean') continue
      next = { ...next, pieces: next.pieces?.map(p => (p.id === piece ? { ...p, flags: [...p.flags.filter(f => f !== mark), ...(value ? [mark] : [])] } : p)) }
    } else next = { ...next, characters: next.characters.map(h => (h.characterId === c.character.id ? { ...h, state: { ...h.state, ...c.character.set } } : h)) }
  }
  return next
}

/**
 * Who with a portrait this view holds, as one string: the tokens that aren't characters, the fighters and the people in the
 * scene. It changes only when who is in view does, which is when their portraits are read again. Empty with nobody.
 */
export const inView = (view: LiveView): string => [
  ...(view.pieces ?? []).filter(p => p.kind === 'entity').map(p => p.id),
  ...(view.fight?.entities ?? []).filter(e => e.side !== view.fight!.sides[0]).map(e => `f:${e.id}`),
  ...(view.people ?? []).map(p => `p:${p.key}`),
].sort().join(' ')

/** What the page does about a message on its socket. A message carries no state, only that something changed. */
export type SocketAction = 'fetch-live' | 'reload-game' | 'fetch-log' | 'none'

export function socketAction(data: unknown, rev: number | null): SocketAction {
  if (typeof data !== 'string') return 'none'
  let msg: unknown
  try {
    msg = JSON.parse(data)
  } catch {
    return 'none'
  }
  if (!msg || typeof msg !== 'object') return 'none'
  const m = msg as { type?: unknown; rev?: unknown }
  if (m.type === 'roster') return 'reload-game'
  if (m.type === 'log') return 'fetch-log'
  // A change this page already has (its own, echoed back) needs no second read.
  if (m.type === 'changed') return typeof m.rev === 'number' && rev !== null && m.rev <= rev ? 'none' : 'fetch-live'
  return 'none'
}

/** Whether this member sets the value by hand: what the GameSet leaves to the rules is the GM's alone (VTTER-374). */
export const maySet = (c: { canEdit: boolean; gmSets?: string[] }, property: string) => c.canEdit && !c.gmSets?.includes(property)

/** How long to wait before reconnecting: 1 s, 2 s, 4 s … up to 30 s. */
export const reconnectDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000)

/** The socket address with its ticket. The ticket works once and only for a few seconds. */
export const socketAddress = (url: string, ticket: string) => `${url}${url.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(ticket)}`
