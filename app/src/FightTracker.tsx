// The fight tracker on a Game page (VTTER-36, ADR 0020): the fight the API runs with the table engine, as this member may
// see it. Turns come from cards; each member plays their own hand, takes their own character's turns and rolls their own
// dodges; the GM plays the foes. Every request goes to the API, which rolls the dice, applies the GameSet's rules and
// refuses what isn't yours, so the page only offers what the view says you can do. Every word of a game comes from the
// view (its GameSet's labels), so this page names none.
//
// It comes in parts, one for each place on the table screen (VTTER-259): FightBar across the top with the turns to come
// (TurnBar.tsx, VTTER-262) and FightMoves (what you can do besides your cards, which are Hand.tsx) along the bottom. The GM's
// own controls, and what only the GM is sent of the foes, are FightControls in the GM panel (VTTER-233). Everyone in the fight
// is on their row of the Table panel (TablePanel.tsx), and what happened is in the table log (VTTER-312).
import { useState, type ReactNode } from 'react'
import CastFace from './CastFace.tsx'
import type { FightBody, FightSetup, FightView } from './api/types.ts'
import { besidesMap, countedFoes, firstChoices, readyFoes, startOf, tickedAtFirst, type OnMap } from './engine/fightStart.ts'
import { FoeCounts, MapFoe, SetupChoices } from './FightFields.tsx'
import { isFoe } from './engine/turnBar.ts'
import { yourMove } from './engine/tableScreen.ts'
import { STAY } from './engine/gameset/run.ts'
import { asks, nameIn } from './engine/turnOptions.ts'
import { needsHex } from './engine/reach.ts'
import { leaveFight } from './useAddFighters.ts'
import { type Aiming, reaches, sender, useAim, wallSays } from './useAim.ts'
import type { LiveTable as Live } from './useLiveTable.ts'
import TurnBar, { type TurnBarProps } from './TurnBar.tsx'
import { NO_PORTRAITS, type Portraits } from './usePortraits.ts'

type Action = FightView['can']['actions'][number]

/** The GM's side of a fight: starting one, the foes with every value the GM is sent, and setting things by hand. Ending it is on the stage (VTTER-360). */
export function FightControls({ table, portraits = NO_PORTRAITS }: { table: Live; portraits?: Portraits }) {
  const live = table.live
  if (!live || live.fight === undefined) return null
  const { fight: view, fightSetup } = live
  const { busy } = table
  const send = (fight: FightBody) => void table.change({ fight })
  const foes = view?.entities.filter(e => e.side !== view.sides[0]) ?? []
  return (
    <section className="panel" aria-labelledby="gm-fight-title">
      <h2 id="gm-fight-title">Fight</h2>
      {live.undo !== undefined && <Undo last={live.undo} busy={busy} onUndo={n => void table.change({ undo: { n } })} />}
      {view
        ? (
          <div className="fight">
            {foes.length > 0 && <Fighters label="Foes" entities={foes} view={view} portraits={portraits} busy={busy} onLeave={live.joining && (id => leaveFight(view, id, send))} />}
            <ByHand view={view} busy={busy} send={send} />
          </div>
        )
        : fightSetup
          ? (
            <>
              <p className="muted">No fight under way. Start combat is on the stage.</p>
              <details className="fight-by-hand">
                <summary>Set one up by hand</summary>
                <StartFight key={`${live.stage.sceneId ?? ''}|${live.stage.mapId ?? ''}`} gameSet={live.gameSet} setup={fightSetup} send={send} busy={busy} />
              </details>
            </>
          )
          : <p className="muted">No fight under way.</p>}
    </section>
  )
}

/** Takes back the last action of the fight, which it names (VTTER-337). Pressed again, the one before. */
function Undo({ last, busy, onUndo }: { last: { n: number; label: string } | null; busy: boolean; onUndo: (n: number) => void }) {
  return (
    <button type="button" className="btn ghost fight-undo" disabled={busy || !last} onClick={() => last && onUndo(last.n)}>
      {last ? `Undo: ${last.label}` : 'Nothing left to undo'}
    </button>
  )
}

function StartFight({ gameSet, setup, send, busy }: { gameSet: string; setup: FightSetup; send: (f: FightBody) => void; busy: boolean }) {
  // The foes standing on the map are in it unless the GM says otherwise (VTTER-306), so nobody counts them again.
  const onMap = setup.tokens ?? []
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const ticked = (t: OnMap) => picked[t.id] ?? tickedAtFirst(t)
  // The scene on the stage brings its own foes; the GM can change how many of each.
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(besidesMap(setup).map(f => [f.id, f.count])))
  const [chosen, setChosen] = useState<Record<string, string>>(() => firstChoices(setup))
  const foes = countedFoes(counts)
  if (!setup.foes.length && !readyFoes(gameSet, setup.foes).length) return <p className="muted">This adventure has no foes to fight.</p>
  return (
    <form className="fight-start" onSubmit={e => { e.preventDefault(); send(startOf(setup, foes, ticked, chosen)) }}>
      {onMap.length > 0 && (
        <fieldset>
          <legend>On the map</legend>
          <p className="fine">Everyone at the table sees who is in a fight, even someone whose token you haven't shown.</p>
          <ul className="rows">
            {onMap.map(t => (
              <MapFoe key={t.id} gameSet={gameSet} token={t} checked={ticked(t)} busy={busy} onCheck={on => setPicked(p => ({ ...p, [t.id]: on }))} />
            ))}
          </ul>
        </fieldset>
      )}
      <FoeCounts gameSet={gameSet} legend={onMap.length ? 'Not on the map' : 'Foes'} foes={setup.foes} counts={counts} onCounts={setCounts} bestiary />
      <SetupChoices setup={setup} chosen={chosen} onChosen={setChosen} />
      <button type="submit" className="btn" disabled={busy || !(foes.length || onMap.some(ticked))}>Start the fight</button>
    </form>
  )
}

/** The round, whose turn it is and who the table is waiting for, then a card for each turn to come (TurnBar.tsx). */
export function FightBar({ add, pot, ...props }: TurnBarProps & { /** What the table reads beside the turns (VTTER-374). */ pot?: ReactNode; /** The GM's button that adds fighters (VTTER-353). */ add?: ReactNode }) {
  const { view } = props
  const play = view.playing.at(-1)
  return (
    <div className="fight-bar" role="group" aria-label="Turn">
      <div className="fight-now">
        {/* Here too, because a panel open on a phone covers the hand. First, so a narrow screen never cuts it off. */}
        {yourMove(view) && !view.turn && <b className="chip-tag">Your move</b>}
        <span>
          {view.over ? <b>{view.over.text}</b> : <b>Round {view.round}</b>}
          {view.game.filter(g => g.setting === undefined).map(g => <span key={g.label}> · {g.label}: {g.value}</span>)}
        </span>
        {/* Always here, so a screen reader hears each turn begin. */}
        <b role="status" className={view.turn ? 'sr-only' : undefined}>{view.over ? '' : view.active ? `${nameIn(view)(view.active)}'s turn` : play ? `Playing: ${play.names}` : ''}</b>
        {view.waiting?.kind === 'other' && <span role="status">{view.waiting.text}</span>}
      </div>
      <TurnBar {...props} />
      {pot}
      {add}
    </div>
  )
}

interface Part { view: FightView; busy: boolean; send: (f: FightBody) => void }

/** What the fight waits for you to answer, roll or throw. */
export function Asked({ view, busy, send }: Part) {
  const w = view.waiting
  if (!w || !asks(view)) return null
  return (
    <div className="notice fight-waiting" role="status">
      {w.kind === 'question' && (
        <>
          <p><b>{w.entity}</b>: {w.label}?</p>
          <div className="fight-buttons" role="group" aria-label="Answer">
            {w.options?.map(o => <button key={o} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'answer', value: o })}>{o}</button>)}
            {w.min !== undefined && w.max !== undefined && Array.from({ length: w.max - w.min + 1 }, (_, i) => w.min! + i).map(n => (
              <button key={n} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'answer', value: n })}>{n}</button>
            ))}
          </div>
        </>
      )}
      {w.kind === 'roll' && (
        <p>{w.text} <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'roll' })}>{w.label}</button></p>
      )}
      {w.kind === 'place' && (
        <p>
          {w.hexes.length ? `Tap where ${w.entity} goes on the map.` : `There is nowhere for ${w.entity} to go.`}{' '}
          <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'answer', value: STAY })}>Leave {w.entity} there</button>
        </p>
      )}
      {w.kind === 'agree' && (
        <>
          <p>{w.text}</p>
          <div className="fight-buttons" role="group" aria-label="Answer">
            <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'agree', yes: true })}>{w.yes}</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => send({ do: 'agree', yes: false })}>{w.no}</button>
          </div>
        </>
      )}
      {w.kind === 'other' && !w.roll && !view.can.actions.length && <p>{w.text}.</p>}
      {w.kind === 'throw' && <p>Throw your dice on the stage.</p>}
      {w.kind === 'other' && w.roll && (
        <p>{w.text} <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'throw' })}>Roll for them</button></p>
      )}
      {(w.kind === 'roll' || w.kind === 'other') && view.can.actions.length > 0 && (
        <div className="fight-buttons" role="group" aria-label="Before the roll">
          <span className="muted">{w.kind === 'other' ? `${w.text}. First, you can` : 'First, you can'}</span>
          {view.can.actions.map(a => (
            <button key={`${a.entity} ${a.action}`} type="button" className="chip" title={a.about} disabled={busy}
              onClick={() => send({ do: 'act', entity: a.entity, action: a.action, ...(a.targets ? { target: a.targets[0] } : {}) })}>
              {a.label}{a.cost && <small> · {a.cost}</small>}
            </button>
          ))}
        </div>
      )}
      {w.cancel && <button type="button" className="btn ghost" disabled={busy} onClick={() => send({ do: 'cancel' })}>Cancel</button>}
    </div>
  )
}

/** A turn's own strip has the button that ends it (TurnStrip.tsx). */
const endsHere = ({ can, turn }: FightView) => can.endTurn && !(turn && can.stop)

const opens = ({ can, ...view }: FightView) => can.begin.length > 0 || can.bonus.length > 0 || can.extra.length > 0 || can.joker.length > 0 || can.finish || can.endRound || endsHere({ can, ...view })

/** The buttons that set a turn going, move the round on, or play a card that is nobody's turn. */
export function Openers({ view, busy, send }: Part) {
  const name = nameIn(view)
  const can = view.can
  if (view.over || !opens(view)) return null
  return (
    <div className="fight-buttons" role="group" aria-label="Your moves">
      {can.begin.map(id => (
        <button key={`begin-${id}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'begin', entity: id })}>
          Start {name(id)}'s turn
        </button>
      ))}
      {can.bonus.map(id => (
        <button key={`bonus-${id}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'bonus', entity: id })}>
          Bonus action: {name(id)}
        </button>
      ))}
      {can.finish && <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'finish' })}>Finish the card</button>}
      {can.extra.map(x => (
        <button key={`extra-${x.hand}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'extra', hand: x.hand })}>{x.text}</button>
      ))}
      {can.endRound && <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'endRound' })}>{can.extra.length ? 'Pass, and start the next round' : 'End the round'}</button>}
      {endsHere(view) && <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'endTurn' })}>{view.turn ? 'Done' : 'End the turn'}</button>}
      {can.joker.flatMap(x => x.targets.map(t => (
        <button key={`joker-${x.hand}-${t}`} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'joker', hand: x.hand, target: t })}>
          {view.labels.joker} on {name(t)}
        </button>
      )))}
    </div>
  )
}

/** What the fight asks of you and offers you now, besides what your cards do. */
export function FightMoves({ view, table, byHand = false, aim, offMap, listed = true }: {
  view: FightView; table: Live
  /** You throw your own dice, so what you do waits for them (VTTER-301). */
  byHand?: boolean
  /** The aim shared with the map (VTTER-240). */
  aim?: Aiming
  /** While the map finishes that aim, who has no token there to tap (VTTER-375). */
  offMap?: string[]
  /** False where what is asked of you and the buttons that move the fight on are in the strip already (TurnStrip.tsx). */
  listed?: boolean
}) {
  const send = sender(table, byHand)
  const own = useAim(view, table, send)
  const aiming = aim ?? own
  const busy = table.busy
  const name = nameIn(view)
  const { can, waiting: w } = view
  const asked = listed && asks(view)
  // Chosen somewhere else, such as from a token, so who it is aimed at is asked here.
  const elsewhere = aiming.action && !can.actions.includes(aiming.action) ? aiming.action : null
  const offered = !view.over && !w && ((listed && opens(view)) || can.actions.length > 0)
  // With nothing asked or offered it takes no room beside the cards.
  if (!asked && !offered && !elsewhere) return null
  return (
    <div className="fight">
      {elsewhere && !w && <AimList action={elsewhere} name={name} busy={busy} aiming={aiming} offMap={offMap} />}
      {asked && <Asked view={view} busy={busy} send={send} />}
      {offered && (
        <div className="fight-turn">
          {listed && <Openers view={view} busy={busy} send={send} />}
          {view.active && (
            <Actions
              label={`${name(view.active)}'s actions`} name={name} busy={busy} aiming={aiming} offMap={offMap}
              actions={can.actions.filter(a => a.entity === view.active && !a.anyTime)}
            />
          )}
          <Attacks view={view} name={name} busy={busy} send={send} />
          <AnyTime view={view} name={name} busy={busy} aiming={aiming} offMap={offMap} />
        </div>
      )}
    </div>
  )
}

/**
 * The attacks on a character's sheet: the one in hand, and a tap to change to another (VTTER-89). It is whoever's turn it is,
 * when they are yours, or else your only character.
 */
export function Attacks({ view, name, busy, send }: { view: FightView; name: (id: string) => string; busy: boolean; send: (f: FightBody) => void }) {
  const armed = [...new Set(view.attacks.map(a => a.entity))]
  const who = armed.find(id => id === view.active) ?? (armed.length === 1 ? armed[0] : undefined)
  const lines = view.attacks.filter(a => a.entity === who)
  if (!who || !lines.length) return null
  const warnings = lines.find(a => a.inHand)?.warnings ?? []
  return (
    <div className="fight-attacks">
      <div className="fight-buttons" role="group" aria-label={`${name(who)}'s attacks`}>
        <span className="muted">{armed.length > 1 ? `${name(who)}, in hand` : 'In hand'}</span>
        {lines.map(a => (
          <button key={a.row} type="button" className={`chip${a.inHand ? ' active' : ''}`} aria-pressed={a.inHand} disabled={busy || (!a.inHand && !a.can)}
            onClick={() => { if (!a.inHand) send({ do: 'act', entity: a.entity, action: a.action, row: a.row }) }}>
            {a.name || 'Attack'} · {a.hit} · {a.deals}
          </button>
        ))}
      </div>
      {warnings.map(w => <p key={w} className="cs-warn">{w}</p>)}
    </div>
  )
}

function Fighters({ label, entities, view, portraits, busy, onLeave }: {
  label: string; entities: FightView['entities']; view: FightView; portraits: Portraits; busy: boolean; onLeave?: (id: string) => void
}) {
  return (
    <ul className="rows" aria-label={label}>
      {entities.map(e => (
        <li key={e.id} className={`row fight-entity${e.active ? ' active' : ''}`} aria-label={e.name} data-row={e.id} tabIndex={-1}>
          {e.side !== view.sides[0] && <CastFace name={e.name} url={portraits.fighters[e.id]} tone="hostile" onStale={portraits.stale} />}
          <b>{e.name}</b>{!e.inPlay && <span className="muted"> · out of the fight</span>}
          {e.values.map(v => <span key={v.label} className="live-stat">{v.label} {v.text}</span>)}
          {e.conditions.length > 0 && <span className="muted">{e.conditions.join(', ')}</span>}
          {onLeave && isFoe(view, e.id) && <button type="button" className="account-btn" disabled={busy} aria-label={`Take ${e.name} out of the fight`} onClick={() => onLeave(e.id)}>Take out of the fight</button>}
        </li>
      ))}
    </ul>
  )
}

/**
 * Who the action being aimed can be aimed at: the same pick the map makes. With a map up you tap a token there, and only those with
 * none are named here (VTTER-375), folded away while someone can be tapped.
 */
export function AimList({ action: current, name, busy, aiming, offMap }: {
  action: Action; name: (id: string) => string; busy: boolean; aiming: Aiming; offMap?: string[]
}) {
  const { picked, area, at } = aiming
  if (offMap) {
    if (!offMap.length) return null
    return (
      <details className="fight-off-map" open={offMap.length === current.targets?.length || undefined}>
        <summary>Not on the map ({offMap.length})</summary>
        <div className="fight-buttons" role="group" aria-label={`Aim ${current.label}`}>
          {offMap.map(t => <button key={t} type="button" className={`chip${picked.includes(t) ? ' active' : ''}`} aria-pressed={picked.includes(t)} disabled={busy} onClick={() => aiming.pick(t)}>{name(t)}</button>)}
        </div>
      </details>
    )
  }
  const isWall = current.area?.kind === 'strip'
  if (!current.targets && !isWall) return null
  // An area is centred on, or runs through, whoever is picked here.
  const placing = current.area && needsHex(current.area)
  const others = placing || !current.area ? [] : current.unsure ?? []
  return (
    <div className="fight-aim">
      {current.rangeName !== undefined && <p className="fine">{reaches(current).trim()}</p>}
      <div className="fight-buttons" role="group" aria-label={`Aim ${current.label}`}>
        {placing && <span className="muted">{{ line: 'Through', cone: 'Towards', burst: 'Centred on', strip: 'Starting at', around: '' }[current.area!.kind]}</span>}
        {(isWall ? Object.keys(at).filter(t => t !== current.entity) : current.area && !placing ? others : current.targets ?? []).map(t => {
          const on = placing ? at[t] : undefined
          return (
            <button key={t} type="button" className={`chip${picked.includes(t) ? ' active' : ''}`} aria-pressed={picked.includes(t)} disabled={busy}
              onClick={() => (on !== undefined ? aiming.place(on) : aiming.pick(t))}>
              {name(t)}{current.rangeName && current.unsure?.includes(t) ? <span> · range not known</span> : null}
            </button>
          )
        })}
        {current.far?.map(f => <button key={f.id} type="button" className="chip" disabled>{name(f.id)}<span> · {f.why}</span></button>)}
        {aiming.turn && <button type="button" className="chip" disabled={busy} onClick={aiming.turn}>Turn it</button>}
        {(current.many || isWall) && <button type="button" className="btn" disabled={busy || !aiming.go} onClick={aiming.go}>Go</button>}
        <button type="button" className="btn ghost" onClick={aiming.cancel}>Cancel</button>
      </div>
      {(aiming.refused || area) && (
        <p className="fine" role="status">
          {aiming.refused || (area && ('why' in area ? `${area.why}.` : isWall ? wallSays(current, aiming) : area.caught.length ? `Catches ${area.caught.map(name).join(', ')}.` : 'Nobody is in that area.'))}
        </p>
      )}
    </div>
  )
}

/** The actions on offer, then who each is aimed at: the same pick the map makes (VTTER-240), for anyone who can't use it or has none up. */
function Actions({ label, actions, name, busy, aiming, offMap }: {
  label: string; actions: Action[]; name: (id: string) => string; busy: boolean; aiming: Aiming; offMap?: string[]
}) {
  if (!actions.length) return null
  const { action } = aiming
  const current = action && actions.includes(action) ? action : null
  return (
    <>
      {/* First, so choosing one never leaves who to aim it at out of sight below. */}
      {current && <AimList action={current} name={name} busy={busy} aiming={aiming} offMap={offMap} />}
      <div className="fight-buttons" role="group" aria-label={label}>
        {actions.map(a => (
          <button key={`${a.entity}-${a.action}-${a.row ?? ''}`} type="button" className={`chip${current === a ? ' active' : ''}`} disabled={busy} onClick={() => aiming.choose(a)}>
            {a.label}{a.row ? ` (${a.row})` : ''}
          </button>
        ))}
      </div>
    </>
  )
}

/** What can be done at any time, on anyone's turn: for each of your fighters in turn. */
function AnyTime({ view, name, busy, aiming, offMap }: { view: FightView; name: (id: string) => string; busy: boolean; aiming: Aiming; offMap?: string[] }) {
  const mine = [...new Set(view.can.actions.filter(a => a.anyTime).map(a => a.entity))]
  const [who, setWho] = useState('')
  if (!mine.length) return null
  const chosen = mine.includes(who) ? who : mine[0]!
  return (
    <details className="fight-any-time">
      <summary>Any time</summary>
      {mine.length > 1 && (
        <label className="field">
          <span>Who</span>
          <select value={chosen} onChange={e => setWho(e.target.value)}>
            {mine.map(id => <option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
      )}
      <Actions label={`${name(chosen)}: any time`} name={name} busy={busy} aiming={aiming} offMap={offMap}
        actions={view.can.actions.filter(a => a.anyTime && a.entity === chosen)} />
    </details>
  )
}

/** Puts an Entity's value right, such as a foe's after damage went wrong. A fight that ended by mistake goes on (VTTER-89). */
function Correct({ view, busy, send }: { view: FightView; busy: boolean; send: (f: FightBody) => void }) {
  const [picked, setPicked] = useState('')
  const [typed, setTyped] = useState('')
  const key = (c: FightView['correct'][number]) => `${c.entity} ${c.property}`
  const current = view.correct.find(c => key(c) === picked)
  if (!view.correct.length) return null
  const name = nameIn(view)
  return (
    <form className="fight-correct" onSubmit={e => {
      e.preventDefault()
      if (current && typed !== '') send({ do: 'correct', entity: current.entity, property: current.property, value: Number(typed) })
    }}>
      <label className="field">
        <span>Correct a value</span>
        <select value={picked} onChange={e => {
          setPicked(e.target.value)
          setTyped(String(view.correct.find(c => key(c) === e.target.value)?.value ?? ''))
        }}>
          <option value="">Choose</option>
          {view.correct.map(c => <option key={key(c)} value={key(c)}>{name(c.entity)}: {c.label} {c.value}/{c.max}</option>)}
        </select>
      </label>
      {current && (
        <>
          <label className="field">
            <span>{current.label} now (0 to {current.max})</span>
            <input type="number" required min={0} max={current.max} step={1} value={typed} onChange={e => setTyped(e.target.value)} />
          </label>
          <button type="submit" className="btn" disabled={busy || typed === ''}>Set {current.label}</button>
        </>
      )}
    </form>
  )
}

/** The GM's hand on the fight: game values the GameSet lets the GM set, conditions, and values to put right. */
function ByHand({ view, busy, send }: { view: FightView; busy: boolean; send: (f: FightBody) => void }) {
  const [entity, setEntity] = useState('')
  // Once it's over, the one thing left to do by hand is to put right what ended it.
  if (view.over) return !view.correct.length ? null : (
    <details className="fight-by-hand">
      <summary>By hand</summary>
      <Correct view={view} busy={busy} send={send} />
    </details>
  )
  const target = view.entities.find(e => e.id === entity && e.inPlay)
  return (
    <details className="fight-by-hand">
      <summary>By hand</summary>
      {view.byHand.map(b => (
        <label key={b.game} className="check">
          <input type="checkbox" checked={b.value === true} disabled={busy} onChange={e => send({ do: 'set', game: b.game, value: e.target.checked })} />
          {' '}{b.label}
        </label>
      ))}
      <label className="field">
        <span>Set or clear a condition on</span>
        <select value={entity} onChange={e => setEntity(e.target.value)}>
          <option value="">Choose</option>
          {view.entities.filter(e => e.inPlay).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      {target && (
        <label className="field">
          <span>Condition</span>
          <select value="" disabled={busy} onChange={e => {
            const condition = e.target.value
            if (!condition) return
            const has = target.conditions.some(c => c.toLowerCase() === condition.replace(/-/g, ' ').toLowerCase())
            send({ do: 'condition', entity: target.id, condition, on: !has })
          }}>
            <option value="">Choose</option>
            {view.conditions.map(c => <option key={c} value={c}>{c.replace(/-/g, ' ')}</option>)}
          </select>
        </label>
      )}
      <Correct view={view} busy={busy} send={send} />
    </details>
  )
}
