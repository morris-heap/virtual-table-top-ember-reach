// Who the action you chose is aimed at (VTTER-240), shared by the moves along the bottom and the map on the stage, so either
// can finish what the other began. Choosing an action marks who it reaches; picking someone sends it. An area waits for its
// hex, then shows who it catches before it goes.
import { useMemo, useState } from 'react'
import type { FightBody, FightView } from './api/types.ts'
import { against, fieldOf, firstPlace, marks, type Mark, type Placed, placed, reached } from './engine/aiming.ts'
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
  /** Sends an area, or an action with many targets, at who it has now. Undefined until there is someone. */
  go?: () => void
  cancel: () => void
}

/** Sends a fight change, saying when whoever sends it throws their own dice for it. */
export const sender = (table: Live, byHand: boolean) => (fight: FightBody) =>
  void table.change({ fight: byHand && (fight.do === 'act' || fight.do === 'begin' || fight.do === 'roll' || fight.do === 'draw') ? { ...fight, byHand } : fight })

const same = (a: Action, b: Pick<Action, 'entity' | 'action' | 'row'>) => a.entity === b.entity && a.action === b.action && a.row === b.row

export function useAim(view: FightView | null, table: Live, send: (fight: FightBody) => void): Aiming {
  const [chosen, setChosen] = useState<Pick<Action, 'entity' | 'action' | 'row'> | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [hex, setHex] = useState<number | null>(null)
  // Set down, or only shown where the pointer is (VTTER-372).
  const [down, setDown] = useState(false)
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
  const area = field && action ? placed(field, action, needs ? hex ?? firstPlace(field, action) : null) : null
  const loose = needs && !down
  const caught = area && 'caught' in area ? area.caught : []
  // For an area, only someone with no token to go by is picked by name.
  const by = action?.area ? picked.filter(t => action.unsure?.includes(t)) : picked.filter(t => action?.targets?.includes(t))
  const targets = [...caught, ...by.filter(t => !caught.includes(t))]

  const clear = () => { setPicked([]); setHex(null); setDown(false); setRefused('') }
  const cancel = () => { setChosen(null); clear() }
  const act = (a: Action, aim: { target?: string; targets?: string[]; hex?: number }) => {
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
  const goes = action?.targets && action.many && targets.length > 0 && !(area && 'why' in area) && !(loose && action.targets.some(t => field?.at[t] !== undefined))
  return {
    action, picked: targets, area, loose, at: field?.at ?? {}, refused, cancel,
    choose: (a, target) => {
      clear()
      if (!a.targets) return act(a, {})
      setChosen({ entity: a.entity, action: a.action, ...(a.row !== undefined ? { row: a.row } : {}) })
      if (target === undefined) return
      const on = field?.at[target]
      if (a.area && on !== undefined) { if (needsHex(a.area)) { setHex(on); setDown(true) } } else pickFor(a, target, [])
    },
    pick: target => {
      if (action && target !== null) pickFor(action, target, picked)
      else setRefused('It can\'t be aimed there. Pick someone who is marked, or cancel.')
    },
    place: to => { setRefused(''); setHex(to); setDown(true) },
    hover: (to, carried = false) => {
      // A shape that starts at whoever acts has no direction over their own hex, so it stays as it was.
      if (!needs || (!carried && down) || (turns(action.area!) && to === field?.at[action.entity])) return
      setHex(to)
      if (carried) { setRefused(''); setDown(true) }
    },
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
  /** Everyone it may be aimed at is on the map, so a small screen can put the list away. */
  whole: boolean
  onHex: (hex: number) => void
  /** The pointer is over a hex, or drags the area there: what is being placed follows it. */
  onOver?: (hex: number, carried: boolean) => void
  onToken: (token: string | null) => void
  go?: () => void
  cancel: () => void
}

/** Where a token a rule moves goes, picked on the map (VTTER-359). The strip says it, with the way to leave them there. */
export function mapPlace(view: FightView | null, send: (fight: FightBody) => void): MapAim | undefined {
  const w = view?.waiting
  if (w?.kind !== 'place') return undefined
  const token = view!.tokens?.[w.who]
  return {
    says: null, marks: token === undefined ? {} : { [token]: 'picked' }, why: {}, reach: w.hexes, cells: [], placing: true, whole: true,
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
  const catches = area && 'caught' in area && (area.caught.length ? `It catches ${area.caught.map(nameOf).join(', ')}.` : 'Nobody is in that area.')
  return {
    says: aiming.refused || (area && 'why' in area ? `${area.why}.` : loose ? `${action.label}: ${turns(action.area!) ? 'turn it, then ' : ''}tap a hex to set it down.${catches ? ` ${catches}` : ''}` : '') || catches
      || `${action.label}: ${placing ? 'tap a hex' : action.many ? 'tap everyone it is aimed at' : 'tap who it is aimed at'}.${reaches(action)}`,
    marks: marks(view, action, aiming.picked),
    why: Object.fromEntries((action.far ?? []).flatMap(f => (tokens[f.id] === undefined ? [] : [[tokens[f.id]!, f.why]]))),
    reach: reached(field, action), cells: area && 'cells' in area ? area.cells : [], placing,
    whole: action.targets?.length !== 0 && (action.targets ?? []).every(t => tokens[t] !== undefined),
    onHex: aiming.place,
    ...(placing ? { onOver: aiming.hover } : {}),
    onToken: token => aiming.pick(Object.keys(tokens).find(e => tokens[e] === token) ?? null),
    ...(aiming.go ? { go: aiming.go } : {}), cancel: aiming.cancel,
  }
}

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
