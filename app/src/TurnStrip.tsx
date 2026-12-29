// Your turn, along the bottom of the table (VTTER-311): what you have left to spend and nothing else, so the map stays clear.
// Tapping one lists everything it can go on (VTTER-354), and what you don't want is skipped at the bottom of its list. What you
// can do also opens over the map for whoever you tap: a foe, a friend or yourself. A turn ends by itself once everything is spent
// (VTTER-310), and End turn ends it at once, whatever is left (VTTER-374). Every word and cost comes from the API's view, which only sends what is allowed.
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { tokensDefinition } from '../../api/src/tokens.ts'
import CastFace from './CastFace.tsx'
import type { FightBody, FightView, LiveView } from './api/types.ts'
import { distance } from './engine/hex.ts'
import { pieceRulesOf, rangeBand } from './engine/pieces.ts'
import { fighterLook } from './engine/turnBar.ts'
import { canStrike, endsTurn, nameIn, type Option, ownOptions, spendList, targetOptions, unseen } from './engine/turnOptions.ts'
import { AimList, Asked, Attacks, Openers } from './FightTracker.tsx'
import { tint } from './tint.ts'
import type { Aiming, MapAim } from './useAim.ts'
import { NO_PORTRAITS, type Portraits } from './usePortraits.ts'

/** What is open over the map: the options against a fighter (yourself among them), or what something left can be spent on. */
export type TurnSheetFor = { fighter: string } | { spend: string }

interface StripProps {
  view: FightView
  busy: boolean
  send: (f: FightBody) => void
  /** The character this member brought. */
  own?: string
  aiming: Aiming
  /** While the map finishes the aim, who has no token there to tap. Only they are listed here (VTTER-375). */
  offMap?: string[]
  /** An aim the map finishes but this says, with its buttons, so nothing lies over a small screen's map. It takes the place of what is left to spend. */
  aim?: MapAim
  /** Is there a map to tap? */
  onMap: boolean
  onOpen: (sheet: TurnSheetFor) => void
}

export default function TurnStrip({ view, busy, send, own, aiming, offMap, aim, onMap, onOpen }: StripProps) {
  const { turn, can } = view
  const name = nameIn(view)
  const asked = view.waiting !== null
  const mine = turn && turn.entity === own
  // The turn is only waiting for what still belongs to it, such as another go at the same roll.
  const last = turn && can.endTurn ? can.actions.filter(a => a.now && a.entity === turn.entity) : []
  return (
    <div className="turn-now" role="group" aria-label={turn ? (mine ? 'Your turn' : `${name(turn.entity)}'s turn`) : 'Your move'}>
      <Asked view={view} busy={busy} send={send} />
      {turn && !asked && (
        <>
          {aim ? <p className="turn-hint" role="status">{aim.says}</p> : <p className="turn-hint">
            <b>{mine ? 'Your turn' : `${name(turn.entity)}'s turn`}</b>
            {onMap && !can.endTurn && <span className="muted"> · tap {mine ? 'a foe, yourself or a hex' : 'a token or a hex'}</span>}
          </p>}
          {aim ? <div className="turn-aim">
            {aim.go && <button type="button" className="btn" disabled={busy} onClick={aim.go}>Go</button>}
            {aim.turn && <button type="button" className="btn ghost" disabled={busy} onClick={aim.turn}>Turn it</button>}
            <button type="button" className="btn ghost" onClick={aim.cancel}>Cancel</button>
          </div> : <div className="turn-pips" role="group" aria-label="Left this turn">
            {turn.spends.map(s => {
              const many = s.left > 1 ? ` ×${s.left}` : ''
              return (
                <button key={s.id} type="button" className={`turn-pip${s.left <= 0 ? ' spent' : s.usable ? '' : ' stuck'}`} aria-haspopup="dialog" disabled={busy || s.left <= 0}
                  aria-label={s.left <= 0 ? `${s.label}: spent` : `${s.label}${many}: ${s.usable ? 'left' : 'can\'t be used now'}`} onClick={() => onOpen({ spend: s.id })}>
                  <span className="dot" aria-hidden="true" />{s.label}{many}
                </button>
              )
            })}
          </div>}
          {last.map(a => <button key={`${a.action} ${a.row ?? ''}`} type="button" className="btn" disabled={busy} onClick={() => aiming.choose(a)}>{a.label}</button>)}
          {can.stop && <button type="button" className="btn turn-end" disabled={busy} onClick={() => send({ do: 'endTurn' })}>End turn</button>}
        </>
      )}
      {!asked && <Openers view={view} busy={busy} send={send} />}
      {turn && aiming.action && <AimList action={aiming.action} name={name} busy={busy} aiming={aiming} offMap={offMap} />}
    </div>
  )
}

/** Where a sheet goes on a computer: beside whoever it is about. */
export interface Anchor { x: number; y: number; size: number }

interface SheetProps {
  view: FightView
  live: LiveView
  about: TurnSheetFor
  busy: boolean
  send: (f: FightBody) => void
  own?: string
  aiming: Aiming
  portraits?: Portraits
  /** Set on a computer once the map says where the token is. */
  anchor?: Anchor
  /** Told the element, so the map can keep clear of it. */
  onCover: (el: HTMLElement | null) => void
  onOpen: (sheet: TurnSheetFor) => void
  onClose: () => void
  /** Something was chosen, so whoever was picked is let go. */
  onDone: () => void
}

const WIDE = 380

export function TurnSheet({ view, live, about, busy, send, own, aiming, portraits = NO_PORTRAITS, anchor, onCover, onOpen, onClose, onDone }: SheetProps) {
  const id = useId()
  const area = useRef<HTMLDivElement>(null)
  const key = JSON.stringify(about)
  // The keyboard goes to what opened, and back to where it was once it closes.
  useEffect(() => {
    const was = document.activeElement
    area.current?.focus({ preventScroll: true })
    return () => { if (was instanceof HTMLElement && was.isConnected) was.focus({ preventScroll: true }) }
  }, [key])
  const [box, setBox] = useState<HTMLElement | null>(null)
  useEffect(() => { onCover(box); return () => onCover(null) }, [box, key, onCover])

  const turn = view.turn!
  const mine = turn.entity === own
  const name = nameIn(view)
  const fighter = 'fighter' in about ? about.fighter : null
  const itself = fighter === turn.entity
  const act = (work: () => void) => { onDone(); work() }
  const spend = 'spend' in about ? turn.spends.find(s => s.id === about.spend) : undefined
  // What can go on nobody but yourself is taken at once. An area is placed, and what others can have too is aimed (VTTER-359).
  const alone = (a: Option['action']) => !a.area && !a.far?.length && a.targets?.length === 1 && a.targets[0] === turn.entity
  const choose = (o: Pick<Option, 'action'>) => act(() => aiming.choose(o.action, alone(o.action) ? turn.entity : undefined))

  const style = anchor && ((): CSSProperties => {
    const right = anchor.x + anchor.size * 1.4
    const height = box?.offsetHeight ?? 0
    return {
      left: Math.max(8, right + WIDE > window.innerWidth - 8 ? anchor.x - anchor.size * 1.4 - WIDE : right),
      top: Math.max(8, Math.min(anchor.y - 40, window.innerHeight - height - 8)),
    }
  })()

  return (
    <div
      ref={el => { area.current = el; setBox(el) }} className={`turn-sheet${anchor ? ' beside' : ''}`} style={style} role="dialog" aria-labelledby={id} tabIndex={-1}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
    >
      <div className="turn-sheet-head">
        {fighter !== null && <Face view={view} live={live} fighter={fighter} portraits={portraits} />}
        <div>
          <h2 id={id}>{fighter === null ? `${mine ? 'Your' : `${name(turn.entity)}'s`} ${spend?.label ?? ''}${spend && spend.left > 1 ? ` ×${spend.left}` : ''}` : itself && mine ? 'You' : name(fighter)}</h2>
          <p className="muted">{fighter === null ? '' : whereabouts(view, live, turn.entity, fighter, mine)}</p>
        </div>
        <button type="button" className="turn-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {'spend' in about
        ? <Spending view={view} live={live} id={about.spend} mine={mine} busy={busy} send={send} choose={action => act(() => aiming.choose(action))} skip={() => act(() => send({ do: 'skip', property: about.spend }))} />
        : itself
          ? <Itself view={view} live={live} busy={busy} send={send} choose={choose} onOpen={onOpen} />
          : <Target view={view} live={live} target={about.fighter} busy={busy} send={send} choose={o => act(() => aiming.choose(o.action, about.fighter))} />}
    </div>
  )
}

function Face({ view, live, fighter, portraits }: { view: FightView; live: LiveView; fighter: string; portraits: Portraits }) {
  const url = portraits.fighters[fighter]
  const look = fighterLook(view, live, fighter)
  if (url) return <CastFace name={look.name} url={url} tone="hostile" onStale={portraits.stale} />
  return <span className={`turn-face${look.square ? ' square' : ''}`} style={{ background: look.colour }} aria-hidden="true">{look.label}</span>
}

/** How far off someone is, or for whoever is acting, how to move. */
function whereabouts(view: FightView, live: LiveView, from: string, to: string, mine: boolean): string {
  const piece = (id: string) => live.pieces?.find(p => p.id === view.tokens?.[id])
  if (from === to) return piece(from)?.canMove && piece(from)!.at !== null ? 'Tap a hex on the map to move' : ''
  const [a, b] = [piece(from)?.at ?? null, piece(to)?.at ?? null]
  if (!view.grid || a === null || b === null) return ''
  const hexes = distance(view.grid, a, b)
  const rules = pieceRulesOf(live.gameSet)
  const band = rules && rangeBand(rules, hexes)
  return hexes <= 1 ? `Next to ${mine ? 'you' : nameIn(view)(from)}` : `${hexes} hexes away${band ? ` (${band.label})` : ''}`
}

/** Whether the map is where whoever is acting moves: their token stands on it. */
const onStage = (view: FightView, live: LiveView, entity: string) => {
  const token = view.tokens?.[entity]
  return token !== undefined && !!live.pieces?.some(p => p.id === token && p.at !== null)
}

/** Everything one thing left can go on (VTTER-354), and skipping it at the bottom. */
function Spending({ view, live, id, mine, busy, send, choose, skip }: {
  view: FightView; live: LiveView; id: string; mine: boolean; busy: boolean; send: (f: FightBody) => void; choose: (a: Option['action']) => void; skip: () => void
}) {
  const turn = view.turn!
  const spend = turn.spends.find(s => s.id === id)
  const list = spendList(view, id, onStage(view, live, turn.entity))
  const what = `${mine ? 'your' : 'the'} ${spend?.label ?? ''}`
  // A foe goes where the GM puts it: how far it could go isn't worked out.
  const limited = live.pieces?.find(p => p.id === view.tokens?.[turn.entity])?.speed !== undefined
  return (
    <>
      {list.onMap && <p>{limited ? 'Tap a marked hex on the map to move there.' : 'Tap a hex on the map to move there. How far is up to you.'}</p>}
      {!list.onMap && !list.groups.length && <p className="muted">Nothing can use it right now.</p>}
      {list.groups.map(g => (
        <div key={g.title} role="group" aria-label={g.title}>
          <h3 className="turn-group">{g.title}</h3>
          {g.options.map(({ key, action, ...o }) => <OptionRow key={key} {...o} busy={busy} onClick={() => { if (action) choose(action) }} />)}
          {g.strikes && <Beside view={view} live={live} busy={busy} send={send} />}
          {g.strikes && <Attacks view={view} name={nameIn(view)} busy={busy} send={send} />}
        </div>
      ))}
      {list.free.length > 0 && (
        <div role="group" aria-label="Costs nothing">
          <h3 className="turn-group">Costs nothing</h3>
          {list.free.map(({ key, action, ...o }) => <OptionRow key={key} {...o} busy={busy} onClick={() => choose(action)} />)}
        </div>
      )}
      <AnyTime options={list.anyTime} busy={busy} choose={o => choose(o.action)} />
      <div className="turn-skip">
        <button type="button" className="btn ghost" disabled={busy} onClick={skip}>Skip {what}{endsTurn(view, id) && <small> · ends the turn</small>}</button>
      </div>
    </>
  )
}

/** What can be done at any time, folded away: it isn't what the turn is for. */
function AnyTime({ options, busy, choose }: { options: Option[]; busy: boolean; choose: (o: Option) => void }) {
  if (!options.length) return null
  return (
    <details className="turn-any-time">
      <summary>Any time ({options.length})</summary>
      <div className="fight-buttons">{options.map(o => <Chip key={o.key} option={o} busy={busy} choose={choose} />)}</div>
    </details>
  )
}

const Chip = ({ option: o, busy, choose }: { option: Option; busy: boolean; choose: (o: Option) => void }) => (
  <button type="button" className="chip" title={o.about} disabled={busy} onClick={() => choose(o)}>{o.label}{o.cost && <small> · {o.cost}</small>}</button>
)

function OptionRow({ label, about, cost, why, byTable, main = false, busy, onClick }: { label: string; about?: string; cost?: string; why?: string; byTable?: true; main?: boolean; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`turn-option${main ? ' main' : ''}`} disabled={busy || why !== undefined} onClick={onClick}>
      <span><b>{label}</b>{(why ?? about) && <small>{why ?? about}</small>}{byTable && why === undefined && <small className="by-table">Your table applies it</small>}</span>
      {cost && <span className="turn-cost">{cost}</span>}
    </button>
  )
}

function Target({ view, live, target, busy, send, choose }: { view: FightView; live: LiveView; target: string; busy: boolean; send: (f: FightBody) => void; choose: (o: Option) => void }) {
  const options = targetOptions(view, target)
  if (!options.length) return <p className="muted">Nothing left this turn can be done here.</p>
  // Only the attack in hand stands out: it is what a tap on a foe is mostly for.
  const first = canStrike(view, options) ? options[0] : undefined
  return (
    <>
      {options.map(o => <OptionRow key={o.key} {...{ label: o.label, about: o.about, cost: o.cost, why: o.why }} main={o === first} busy={busy} onClick={() => choose(o)} />)}
      {first && <Beside view={view} live={live} busy={busy} send={send} />}
    </>
  )
}

/**
 * What is on the attack before it is made, as the GameSet's own tokens. It is put there from the tokens themselves and stays there
 * (VTTER-374), so there is something to press only for whoever plays someone with no tokens shown, such as the GM for a player.
 */
function Beside({ view, live, busy, send }: { view: FightView; live: LiveView; busy: boolean; send: (f: FightBody) => void }) {
  const entity = view.turn!.entity
  const beside = view.turn?.beside
  const on = beside?.options.find(o => o.on)
  const offered = on ? [] : beside?.options.filter(o => o.can && view.can.actions.some(a => a.entity === entity && a.action === o.action)) ?? []
  if (!beside || (!on && !offered.length)) return null
  const colours = tokensDefinition(live.gameSet)?.prop
  const face = (is: string, label: string) => {
    const disc = colours && [...colours.colours, ...(colours.apart ? [colours.apart] : [])].find(c => c.id === is)
    return disc ? <span className="discs" style={tint(disc)} aria-hidden="true"><i /></span> : label
  }
  return (
    <div className="turn-beside" role="group" aria-label={beside.label}>
      <span className="muted">{beside.label}{on && `: ${on.label}`}</span>
      {on && face(on.is, '')}
      {offered.map(o => (
        <button key={o.is} type="button" className="beside-option" aria-label={o.label} disabled={busy} onClick={() => send({ do: 'act', entity, action: o.action })}>{face(o.is, o.label)}</button>
      ))}
    </div>
  )
}

function Itself({ view, live, busy, send, choose, onOpen }: {
  view: FightView; live: LiveView; busy: boolean; send: (f: FightBody) => void; choose: (o: Option) => void; onOpen: (s: TurnSheetFor) => void
}) {
  const entity = view.turn!.entity
  const { groups, anyTime } = ownOptions(view, onStage(view, live, entity))
  const others = unseen(view)
  const name = nameIn(view)
  return (
    <>
      {others.length > 0 && (
        <div role="group" aria-label="Do something to">
          <p className="muted">Do something to</p>
          <div className="fight-buttons">{others.map(id => <button key={id} type="button" className="chip" onClick={() => onOpen({ fighter: id })}>{name(id)}</button>)}</div>
        </div>
      )}
      {groups.map(g => (
        <div key={g.title} role="group" aria-label={g.title}>
          <p className="muted">{g.title}</p>
          <div className="fight-buttons">{g.options.map(o => <Chip key={o.key} option={o} busy={busy} choose={choose} />)}</div>
        </div>
      ))}
      <Attacks view={view} name={name} busy={busy} send={send} />
      <AnyTime options={anyTime} busy={busy} choose={choose} />
    </>
  )
}
