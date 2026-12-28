// Adding to the fight under way from the GM's stage (VTTER-353): enemies tapped on the map, characters who came late, their
// allies, and foes from the adventure or the game's bestiary, with a token or without. Who may be added, and when they first
// act, come from the API (`joining`), by the Game's GameSet. Nothing is sent until the GM adds them.
import { useState, type RefObject } from 'react'
import type { FightBody, FightView, LiveView } from './api/types.ts'
import { canPick, countedFoes, readyFoes } from './engine/fightStart.ts'
import { isFoe } from './engine/turnBar.ts'
import { nameIn } from './engine/turnOptions.ts'
import type { PlacingHere } from './maps/StageMap.tsx'
import type { MapAim } from './useAim.ts'
import { useFighterPick, type Picked } from './useFighterPick.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

type Joining = NonNullable<LiveView['joining']>
type Enter = Extract<FightBody, { do: 'enter' }>

/** The request that adds them. Whoever has a token is shown to the players, as when a fight starts. */
export const enterOf = (more: Partial<Omit<Enter, 'do' | 'show'>>): Enter => ({ do: 'enter', tokens: [], foes: [], who: [], ...more, show: true })

/** When a newcomer first acts, in words. */
export const firstActs = (when: Joining['when']) => (when === 'next-round' ? 'They act from the next round.' : 'They act this round.')

/** Takes a foe out of the fight (VTTER-353). The last one ends it, so that is asked first. */
export function leaveFight(view: FightView, entity: string, send: (f: FightBody) => void) {
  const others = view.entities.some(e => e.id !== entity && isFoe(view, e.id))
  if (others || window.confirm(`${nameIn(view)(entity)} is the last foe, so the fight ends without them. Take them out?`)) send({ do: 'leave', entity })
}

export interface Adding {
  /** Is there anyone to add now? */
  offered: boolean
  open: () => void
  picking: (Picked & { joining: Joining; who: string[]; type: string }) | null
  aim?: MapAim
  /** The kinds of token a counted foe can be placed as. None where the map takes none. */
  types: { id: string; label: string }[]
  toggle: (token: string) => void
  toggleWho: (id: string) => void
  setCounts: (counts: Record<string, number>) => void
  setType: (type: string) => void
  /** How many are picked, and how many of those are counted foes, who have no token yet. */
  size: number
  counted: number
  add: () => void
  /** Has the next tap on the map say where the counted foes go. */
  place: () => void
  placing: PlacingHere | null
  /** Who a tapped token could add, for the map to offer. */
  joins?: { tokens: string[]; onJoin: (token: string) => void }
  cancel: () => void
}

/** `live` is null whenever this member can't add anyone: a player, between sessions, or with dice to throw first. */
export function useAddFighters(live: LiveView | null, table: Pick<Live, 'change'>, button: RefObject<HTMLButtonElement | null>): Adding {
  const joining = live?.fight && !live.fight.over ? live.joining : undefined
  const here = joining?.tokens ?? []
  const offered = !!joining && (joining.who.length > 0 || here.some(canPick) || joining.foes.length > 0 || readyFoes(live!.gameSet, joining.foes).length > 0)
  // A character's token on the map stands for the character.
  const whoOf = (token: string) => joining?.who.find(w => `c:${w.id}` === token || w.id === token)
  const picker = useFighterPick<{ who: string[]; type: string }>({
    on: offered ? `${live!.stage.sceneId ?? ''}|${live!.stage.mapId ?? ''}` : '', here, onMap: !!live?.pieces, button,
    stranger: id => `${live?.pieces?.find(p => p.id === id)?.name ?? 'That one'} is in the fight already.`,
  })
  const { pick, patch, toggle, close } = picker
  const [placingNow, setPlacing] = useState(false)
  if (placingNow && !pick) setPlacing(false)

  const who = pick?.who.filter(id => joining?.who.some(w => w.id === id)) ?? []
  const foes = countedFoes(pick?.counts ?? {})
  const counted = foes.reduce((n, f) => n + f.count, 0)
  const types = live?.pieces ? live.enemies?.types ?? [] : []
  const type = types.find(t => t.id === pick?.type) ?? types[0]
  // It stays open when the API refuses, so nothing picked is lost.
  const send = (more: Partial<Enter>) => void table.change({ fight: enterOf({ tokens: pick?.tokens ?? [], foes, who, ...more }) }).then(ok => { if (ok) close() })
  const toggleWho = (id: string) => {
    const had = who.includes(id)
    patch({ who: had ? who.filter(w => w !== id) : [...who, id], note: `${joining?.who.find(w => w.id === id)?.name ?? ''} ${had ? 'is out' : 'is in'}.` })
  }
  const onToken = (token: string) => { const w = whoOf(token); if (w) toggleWho(w.id); else toggle(token) }
  const late = (live?.pieces ?? []).filter(p => whoOf(p.id))
  const nameOf = (id: string) => [...joining?.foes ?? [], ...readyFoes(live?.gameSet ?? '', joining?.foes ?? [])].find(f => f.id === id)?.name ?? id
  return {
    offered, toggle, toggleWho, types, size: (pick?.tokens.length ?? 0) + who.length + counted, counted,
    open: () => picker.open({ tokens: [], counts: {}, who: [], type: '', note: '' }),
    picking: pick && joining ? { ...pick, who, type: type?.id ?? '', joining } : null,
    aim: picker.aim && {
      ...picker.aim,
      marks: { ...picker.aim.marks, ...Object.fromEntries(late.map(p => [p.id, who.includes(whoOf(p.id)!.id) ? 'picked' as const : 'in' as const])) },
      why: { ...picker.aim.why, ...Object.fromEntries(late.filter(p => !who.includes(whoOf(p.id)!.id)).map(p => [p.id, 'Can be picked'])) },
      onToken: id => (id === null ? picker.aim!.onToken(null) : onToken(id)),
    },
    setCounts: counts => patch({ counts }),
    setType: t => patch({ type: t }),
    add: () => send({}),
    place: () => setPlacing(true),
    placing: placingNow && pick && type
      ? {
          label: foes.map(f => (f.count > 1 ? `${f.count} × ${nameOf(f.id)}` : nameOf(f.id))).join(' and '),
          onPlace: at => { setPlacing(false); send({ place: { type: type.id, at } }) },
          onCancel: () => setPlacing(false),
        }
      : null,
    ...(offered && !pick ? {
      joins: {
        tokens: [...here.filter(canPick).map(t => t.id), ...late.map(p => p.id)],
        onJoin: token => { const w = whoOf(token); void table.change({ fight: enterOf(w ? { who: [w.id] } : { tokens: [token] }) }) },
      },
    } : {}),
    cancel: () => { setPlacing(false); close() },
  }
}
