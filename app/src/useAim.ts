// Who the action you chose is aimed at (VTTER-240), shared by the moves along the bottom and the map on the stage, so either
// can finish what the other began. Choosing an action marks who it reaches; picking someone sends it. An area waits for its
// hex, then shows who it catches before it goes.
import { useMemo, useState } from 'react'
import type { FightBody, FightView } from './api/types.ts'
import { acrossFrom, against, fieldOf, firstPlace, marks, type Mark, type Placed, placed, reached, turnedFrom } from './engine/aiming.ts'
import { STAY } from './engine/gameset/run.ts'
import { needsHex, turns } from './engine/reach.ts'
import { pieceRulesOf } from './engine/pieces.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

export type Action = FightView['can']['actions'][number]

export interface Aiming {
  /** The action being aimed. */
  action: Action | null
  /** Who is picked so far, for an action with many targets. */
  picked: string[]
  area: Placed | null
  /** Each target's hex, for placing an area from the list. */
  at: Record<string, number>
  /** Why the last pick wasn't taken. */
  refused: string
  /** Aims an action, or takes it at once when it is aimed at nobody or at the one named. */
  choose: (action: Action, target?: string) => void
  /** Null for a tap where nobody can be picked. */
  pick: (target: string | null) => void
  /** Sets an area down on a hex. It can still be moved. */
  place: (hex: number) => void
  /** Shows an area on a hex a pointer is over, until it is set down. One that is dragged is set down as it goes. */
  hover: (hex: number, carried?: boolean) => void
  /** Is the area only being shown, not set down yet? */
  loose: boolean
  /** A wall that has its first hex, so a tap now turns it (VTTER-372). */
  started: boolean
  /** Turns that wall a little further round. */
  turn?: () => void
  /** Sends an area, or an action with many targets, at who it has now. Undefined until there is someone. */
  go?: () => void
  cancel: () => void
}

/** What may roll dice, for itself or for the turn it starts. */
const THROWS = ['act', 'begin', 'roll', 'draw', 'play', 'combo', 'endTurn', 'skip', 'finish'] as const
const mayThrow = (fight: FightBody): fight is Extract<FightBody, { do: (typeof THROWS)[number] }> => (THROWS as readonly string[]).includes(fight.do)

/** Sends a fight change, saying when whoever sends it throws their own dice for it. */
export const sender = (table: Live, byHand: boolean) => (fight: FightBody) =>
  void table.change({ fight: byHand && mayThrow(fight) ? { ...fight, byHand } : fight })

const same = (a: Action, b: Pick<Action, 'entity' | 'action' | 'row'>) => a.entity === b.entity && a.action === b.action && a.row === b.row

export function useAim(view: FightView | null, table: Live, send: (fight: FightBody) => void): Aiming {
  const [chosen, setChosen] = useState<Pick<Action, 'entity' | 'action' | 'row'> | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [hex, setHex] = useState<number | null>(null)
  // Set down, or only shown where the pointer is (VTTER-372).
  const [down, setDown] = useState(false)
  // A wall has its first hex before it is set down: from then on it is turned, towards the hex picked next.
  const [started, setStarted] = useState(false)
  const [towards, setTowards] = useState<number | null>(null)
  const [refused, setRefused] = useState('')
  const action = (chosen && view?.can.actions.find(a => same(a, chosen))) ?? null
  // It can't be done any more, so it isn't still being aimed when it next can.
  if (chosen && !action) setChosen(null)
  const gameSet = table.live?.gameSet
  const pieces = table.live?.pieces
  const field = useMemo(() => {
    const rules = gameSet === undefined ? null : pieceRulesOf(gameSet)
    return view && pieces && rules ? fieldOf(view, pieces, rules.ranges) : null
  }, [view, pieces, gameSet])
  const needs = action?.area !== undefined && needsHex(action.area)
  // Until someone points at a hex it is shown on the nearest one it could catch, so its shape is there to see at once.
  const isWall = action?.area?.kind === 'strip'
  const at = field && action && needs ? hex ?? firstPlace(field, action) : null
  const way = field && action && isWall && at !== null ? towards ?? acrossFrom(field, action, at) : undefined
  const area = field && action ? placed(field, action, at, way) : null
  const loose = needs && !down
  const caught = area && 'caught' in area ? area.caught : []
  // For an area, only someone with no token to go by is picked by name.
  const by = action?.area ? picked.filter(t => action.unsure?.includes(t)) : picked.filter(t => action?.targets?.includes(t))
  const targets = [...caught, ...by.filter(t => !caught.includes(t))]

  const clear = () => { setPicked([]); setHex(null); setDown(false); setStarted(false); setTowards(null); setRefused('') }
  const cancel = () => { setChosen(null); clear() }
  const act = (a: Action, aim: { target?: string; targets?: string[]; hex?: number; towards?: number }) => {
    cancel()
    send({ do: 'act', entity: a.entity, action: a.action, ...(a.row !== undefined ? { row: a.row } : {}), ...aim })
  }
  const pickFor = (a: Action, target: string, had: string[]) => {
    setRefused('')
    const why = a.far?.find(f => f.id === target)?.why
    if (why !== undefined) return setRefused(`${view?.entities.find(e => e.id === target)?.name ?? target}: ${why}.`)
    if (!a.targets?.includes(target)) return setRefused('It can\'t be aimed there. Pick someone who is marked, or cancel.')
    if (!a.many) return act(a, { target })
    setPicked(had.includes(target) ? had.filter(t => t !== target) : [...had, target])
  }
  const stands = isWall && started && area !== null && !('why' in area) && way !== undefined
  const goes = action?.targets && action.many && targets.length > 0 && !(area && 'why' in area) && !(loose && action.targets.some(t => field?.at[t] !== undefined))
  const start = (to: number) => { setHex(to); setTowards(null); setDown(false); setStarted(true) }
  return {
    action, picked: targets, area, loose, started, at: field?.at ?? {}, refused, cancel,
    choose: (a, target) => {
      clear()
      if (!a.targets && !a.area) return act(a, {})
      setChosen({ entity: a.entity, action: a.action, ...(a.row !== undefined ? { row: a.row } : {}) })
      if (target === undefined) return
      const on = field?.at[target]
      if (a.area && on !== undefined) { if (needsHex(a.area)) { setHex(on); setDown(true) } } else pickFor(a, target, [])
    },
    pick: target => {
      if (action && target !== null) pickFor(action, target, picked)
      else setRefused('It can\'t be aimed there. Pick someone who is marked, or cancel.')
    },
    place: to => {
      setRefused('')
      if (!isWall) { setHex(to); setDown(true); return }
      // Its first hex, tapped again, is let go. One that can't start there isn't put there, and the reason shows.
      if (started && to === hex) { setStarted(false); setTowards(null); setDown(false) }
      else if (!started || (area && 'why' in area)) start(to)
      else { setTowards(to); setDown(true) }
    },
    hover: (to, carried = false) => {
      // A shape that starts at whoever acts has no direction over their own hex, so it stays as it was.
      if (!needs || (!carried && down) || (turns(action.area!) && to === field?.at[action.entity])) return
      if (isWall) {
        if (carried) { setRefused(''); start(to) } else if (!started) setHex(to)
        else if (to !== hex) setTowards(to)
        return
      }
      setHex(to)
      if (carried) { setRefused(''); setDown(true) }
    },
    ...(stands ? { turn: () => { setTowards(turnedFrom(field!, hex!, way!)); setDown(true) }, go: () => act(action!, { hex: hex!, towards: way! }) } : {}),
    ...(action && goes ? { go: () => act(action, action.area ? { targets: by, ...(hex !== null && down ? { hex } : {}) } : { targets }) } : {}),
  }
}

/** What the map shows of an aim, and what a tap there does. */
export interface MapAim {
  /** What to do next, or why the last tap wasn't taken. Null where something else on the stage says it, with its own buttons. */
  says: string | null
  marks: Record<string, Mark>
  /** By token, why it is out of range. */
  why: Record<string, string>
  /** The hexes the action reaches, and those its area covers now. */
  reach: number[]
  cells: number[]
  /** A tap picks a hex, not someone. */
  placing: boolean
  /** There is somewhere on the map to tap for it, so a small screen can put away what covers the map. */
  onMap: boolean
  /** Who it may be aimed at that has no token on the map to tap: the only ones a list has to name (VTTER-375). */
  offMap: string[]
  /** The hexes of whoever acts and those they may tap, which the map comes close on. */
  near?: number[]
  onHex: (hex: number) => void
  /** The pointer is over a hex, or drags the area there: what is being placed follows it. */
  onOver?: (hex: number, carried: boolean) => void
  onToken: (token: string | null) => void
  go?: () => void
  /** Turns a wall that has its first hex (VTTER-372). */
  turn?: () => void
  cancel: () => void
}

/** Where a token a rule moves goes, picked on the map (VTTER-359). The strip says it, with the way to leave them there. */
export function mapPlace(view: FightView | null, send: (fight: FightBody) => void): MapAim | undefined {
  const w = view?.waiting
  if (w?.kind !== 'place') return undefined
  const token = view!.tokens?.[w.who]
  return {
    says: null, marks: token === undefined ? {} : { [token]: 'picked' }, why: {}, reach: w.hexes, cells: [], placing: true, onMap: true, offMap: [],
    onHex: hex => { if (w.hexes.includes(hex)) send({ do: 'answer', value: hex }) }, onToken: () => {}, cancel: () => send({ do: 'answer', value: STAY }),
  }
}

/** The aim as the map shows it, or undefined with none under way or no map to aim on. */
export function mapAim(view: FightView | null, aiming: Aiming, ranges: Parameters<typeof fieldOf>[2], pieces: Parameters<typeof fieldOf>[1]): MapAim | undefined {
  const { action, area, loose } = aiming
  const field = view && fieldOf(view, pieces, ranges)
  if (!view || !field || !action) return undefined
  const tokens = view.tokens ?? {}
  const nameOf = (id: string) => view.entities.find(e => e.id === id)?.name ?? id
  const placing = action.area !== undefined && needsHex(action.area)
  const isWall = action.area?.kind === 'strip'
  const targets = action.targets ?? []
  const there = targets.flatMap(t => field.at[t] ?? [])
  const from = field.at[action.entity]
  const catches = !isWall && area && 'caught' in area && (area.caught.length ? `It catches ${area.caught.map(nameOf).join(', ')}.` : 'Nobody is in that area.')
  return {
    says: aiming.refused || (area && 'why' in area ? `${area.why}.` : isWall ? wallSays(action, aiming) : loose ? `${action.label}: ${turns(action.area!) ? 'turn it, then ' : ''}tap a hex to set it down.${catches ? ` ${catches}` : ''}` : '') || catches
      || `${action.label}: ${placing ? 'tap a hex' : action.many ? 'tap everyone it is aimed at' : 'tap who it is aimed at'}.${reaches(action)}`,
    marks: marks(view, action, aiming.picked),
    why: Object.fromEntries((action.far ?? []).flatMap(f => (tokens[f.id] === undefined ? [] : [[tokens[f.id]!, f.why]]))),
    reach: reached(field, action), cells: area && 'cells' in area ? area.cells : [], placing,
    onMap: placing || there.length > 0, offMap: targets.filter(t => field.at[t] === undefined),
    // An area around whoever acts is seen by how far it goes, not by everyone it could catch if they stood in it.
    ...(placing || !there.length ? {} : { near: [...(action.area ? reached(field, action) : there), ...(from === undefined ? [] : [from])] }),
    onHex: aiming.place,
    ...(placing ? { onOver: aiming.hover } : {}),
    onToken: token => aiming.pick(Object.keys(tokens).find(e => tokens[e] === token) ?? null),
    ...(aiming.go ? { go: aiming.go } : {}), ...(aiming.turn ? { turn: aiming.turn } : {}), cancel: aiming.cancel,
  }
}

/** What to do next with a wall: where it starts, then the way it runs. */
export const wallSays = (a: Action, { started, loose }: Pick<Aiming, 'started' | 'loose'>): string =>
  `${a.label}: ${!started ? 'tap the hex it starts in' : loose ? 'tap a hex to turn it that way' : 'tap a hex to turn it again, or its first hex to move it'}.`

/** How far an action goes, in the GameSet's own word, or that the app can't tell. Nothing for one with no range to speak of. */
export const reaches = (a: Action): string =>
  (a.rangeName === undefined ? '' : a.rangeName === null ? ' The app can\'t tell how far it reaches.' : ` Range: ${a.rangeName}.`)

/** What whoever is acting could do to the fighter whose token is picked on the map: the other way in. */
export interface Against {
  name: string
  /** `why` is why it can't be done from there. */
  options: { key: string; label: string; why?: string; choose: () => void }[]
}

export function mapAgainst(view: FightView | null, aiming: Aiming, token: string | null): Against | undefined {
  const target = view && token !== null ? Object.entries(view.tokens ?? {}).find(([, t]) => t === token)?.[0] : undefined
  if (!view || target === undefined || aiming.action) return undefined
  const options = against(view, target).map(({ action: a, why }) => ({
    key: `${a.action} ${a.row ?? ''}`, label: `${a.label}${a.row ? ` (${a.row})` : ''}`, ...(why === undefined ? {} : { why }), choose: () => aiming.choose(a, target),
  }))
  return options.length ? { name: view.entities.find(e => e.id === target)?.name ?? target, options } : undefined
}
