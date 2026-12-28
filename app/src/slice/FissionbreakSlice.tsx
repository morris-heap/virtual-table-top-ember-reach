// The Fissionbreak slice (VTTER-133): two Cadmium Frames on a small hex map, every rule run by the table engine from
// Fissionbreak's GameSet. One device, no accounts, nothing saved. The words on screen are Fissionbreak's; the rules
// behind them are only in data/gamesets/fissionbreak/.

import { useMemo, useState } from 'react'
import type { Auth } from '../auth/useAuth.ts'
import { act, beginTurn, endTurn, newBattle, offers, read, ready, resume, startBattle, type Offer } from '../engine/gameset/battle.ts'
import { mapSpace } from '../engine/gameset/space.ts'
import type { ActionRequest, BattleState, Entity, LogEntry, Question, Rng } from '../engine/gameset/types.ts'
import { DIRECTIONS, edgeSegment, gridPixels, hexCenter, hexCorners } from '../engine/hex.ts'
import Shell from '../Shell.tsx'
import duel from './duel.json'
import { fissionbreak, mapProperties } from './fissionbreak.ts'

const engine = fissionbreak
const space = mapSpace(duel.map, mapProperties)
const SIZE = 26

type Rows = Record<string, Record<string, unknown>>
const frameRows = engine.tables.frame!.rows as Rows
const weaponRows = engine.tables.weapon!.rows as Rows
const sideName = (id: string) => duel.sides.find((s) => s.id === id)?.name ?? id

const ACTION_LABEL: Record<string, string> = { drive: 'Drive', fire: 'Fire', lock: 'Lock', brace: 'Brace', vent: 'Vent' }
const OUTCOME_LABEL: Record<string, string> = { scram: 'Scram!', breach: 'Breach!', meltdown: 'Meltdown!' }
const CONDITION_LABEL: Record<string, string> = { shutdown: 'Shut down', locked: 'Locked', braced: 'Braced' }
const FACING_LABEL = ['N', 'NE', 'SE', 'S', 'SW', 'NW']

/** A fresh random number from the browser's crypto source. */
const cryptoRng: Rng = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32

type Waiting =
  | { kind: 'turn'; entity: string; question: Question; draws: number[] }
  | { kind: 'act'; request: ActionRequest; question: Question; draws: number[] }

function freshBattle(rng: Rng): BattleState {
  const placed = newBattle(engine, duel.frames.map((f) => ({ ...f, table: 'frame' })), duel.sides.map((s) => s.id))
  return startBattle(engine, placed, space, rng)
}

export default function FissionbreakSlice({ auth, rng = cryptoRng }: { auth: Auth; rng?: Rng }) {
  const [battle, setBattle] = useState(() => freshBattle(rng))
  const [waiting, setWaiting] = useState<Waiting | null>(null)
  const [die, setDie] = useState<number | null>(null)
  const [aim, setAim] = useState<Offer | null>(null)
  const [dest, setDest] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const name = (id: string) => {
    const e = battle.entities.find((x) => x.id === id)
    return e ? `${sideName(String(e.values.side))} ${String(frameRows[e.row]!.name)}` : id
  }
  const active = battle.turn.active ? battle.entities.find((e) => e.id === battle.turn.active) ?? null : null
  const available = useMemo(() => (active && !waiting ? offers(engine, battle, space, active.id) : []), [battle, active, waiting])
  const pool = (active?.values.dice as number[] | undefined) ?? []

  function reset() {
    setWaiting(null)
    setDie(null)
    setAim(null)
    setDest(null)
  }

  /** Runs a request, keeping its question if it asks one. */
  function guard(work: () => void) {
    setError(null)
    try {
      work()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function start(entity: string) {
    guard(() => {
      const out = beginTurn(engine, battle, space, entity, rng)
      if (out.pending) setWaiting({ kind: 'turn', entity, question: out.pending, draws: out.draws })
      else setBattle(out.state)
    })
  }

  function pull(n: number) {
    if (waiting?.kind !== 'turn') return
    guard(() => {
      setBattle(beginTurn(engine, battle, space, waiting.entity, resume(rng, waiting.draws), [n]).state)
      reset()
    })
  }

  function take(offer: Offer, target?: string) {
    if (!active || die === null) return
    const request: ActionRequest = { entity: active.id, action: offer.action, row: offer.row, target, die }
    guard(() => {
      const out = act(engine, battle, space, request, rng)
      if (out.pending) {
        setWaiting({ kind: 'act', request, question: out.pending, draws: out.draws })
        setAim(null)
      } else {
        setBattle(out.state)
        reset()
      }
    })
  }

  function move(facing: number) {
    if (waiting?.kind !== 'act' || dest === null) return
    guard(() => {
      setBattle(act(engine, battle, space, waiting.request, resume(rng, waiting.draws), [{ to: dest, facing }]).state)
      reset()
    })
  }

  function finish() {
    guard(() => {
      setBattle(endTurn(engine, battle, space, rng))
      reset()
    })
  }

  const reach = waiting?.question.kind === 'move' ? waiting.question.reach : null
  const targets = new Set(aim?.targets ?? [])
  const choices = die === null ? [] : available.filter((o) => o.dice?.includes(die))

  return (
    <Shell auth={auth} wide gameSet="fissionbreak">
      <header>
        <p className="eyebrow">Fissionbreak · a first slice</p>
        <h1>Two Cadmium Frames</h1>
        <p className="sub">Every rule here runs from Fissionbreak's GameSet tables. One device, both crews take turns, and nothing is saved.</p>
      </header>

      <div className="slice">
        <section className="panel" aria-label="Map">
          <MapView battle={battle} name={name} reach={reach} targets={targets} dest={dest}
            onHex={(hex) => {
              if (reach && hex in reach) setDest(hex)
              const target = battle.entities.find((e) => e.inPlay && e.at === hex && targets.has(e.id))
              if (aim && target) take(aim, target.id)
            }} />
          <p className="muted slice-key">
            <span className="key difficult" /> Difficult <span className="key impassable" /> Impassable <span className="key cover" /> Cover
            <span className="key smoke" /> Blocks sight <span className="key wall" /> Wall
          </p>
        </section>

        <section className="panel" aria-label="Turn">
          {battle.over
            ? <>
                <h2>{battle.over.winner ? `${sideName(battle.over.winner)} wins` : 'Both Frames are gone: a draw'}</h2>
                <button type="button" className="btn" onClick={() => { setBattle(freshBattle(rng)); reset() }}>New battle</button>
              </>
            : <h2>Round {battle.turn.round} · {sideName(battle.turn.side ?? '')}</h2>}

          {error && <p className="notice error" role="alert">{error}</p>}

          {!battle.over && !active && !waiting && ready(battle).map((e) => (
            <button key={e.id} type="button" className="btn" onClick={() => start(e.id)}>Activate {name(e.id)}</button>
          ))}

          {waiting?.kind === 'turn' && waiting.question.kind === 'number' && (() => {
            const q = waiting.question
            const rods = Number(frameRows[battle.entities.find((e) => e.id === waiting.entity)!.row]!.rods)
            return (
              <div className="slice-step">
                <p><strong>Pull how many Rods?</strong> Up to {rods} is safe. Each one past that gives 1 Flux.</p>
                <div className="chips" role="group" aria-label="Rods to pull">
                  {Array.from({ length: q.max - q.min + 1 }, (_, k) => q.min + k).map((n) => (
                    <button key={n} type="button" className="chip" onClick={() => pull(n)}>
                      {n}{n > rods && <span> +{n - rods} Flux</span>}
                    </button>
                  ))}
                </div>
              </div>
            )
          })()}

          {active && !waiting && (
            <div className="slice-step">
              <p><strong>{name(active.id)}</strong>: {pool.length ? 'pick a die, then what to spend it on.' : 'no dice left.'}</p>
              <div className="chips" role="group" aria-label="Dice">
                {pool.map((face, i) => (
                  <button key={i} type="button" className={`chip die${die === i ? ' active' : ''}`} aria-pressed={die === i}
                    onClick={() => { setDie(i); setAim(null) }}>{face}</button>
                ))}
              </div>
              {die !== null && (
                <div className="chips" role="group" aria-label="Spend the die on">
                  {choices.length === 0 && <span className="muted">That die can't pay for anything now.</span>}
                  {choices.map((o) => (
                    <button key={`${o.action}-${o.row ?? ''}`} type="button" className={`chip${aim === o ? ' active' : ''}`}
                      onClick={() => (o.targets ? setAim(o) : take(o))}>
                      {ACTION_LABEL[o.action] ?? o.action}{o.row && ` ${String(weaponRows[o.row]!.name)}`}
                    </button>
                  ))}
                </div>
              )}
              {aim && <p className="muted">Click a highlighted Frame on the map to fire at it.</p>}
              <button type="button" className="btn" onClick={finish}>End activation</button>
            </div>
          )}

          {waiting?.question.kind === 'move' && (
            <div className="slice-step">
              <p><strong>Drive:</strong> click a highlighted hex (your own hex turns in place), then pick a facing.</p>
              {dest !== null && (
                <div className="chips" role="group" aria-label="Facing">
                  {FACING_LABEL.map((label, k) => <button key={label} type="button" className="chip" onClick={() => move(k)}>{label}</button>)}
                </div>
              )}
              <button type="button" className="btn" onClick={reset}>Cancel</button>
            </div>
          )}

          <div className="slice-frames">
            {battle.entities.map((e) => <FrameCard key={e.id} battle={battle} e={e} name={name(e.id)} />)}
          </div>
        </section>
      </div>

      <section className="panel" aria-label="Log">
        <h2>Log</h2>
        <ol className="slice-log">
          {battle.log.slice().reverse().map((entry, i) => {
            const text = describe(entry, name)
            return text ? <li key={battle.log.length - i}>{text}</li> : null
          })}
        </ol>
      </section>
    </Shell>
  )
}

function FrameCard({ battle, e, name }: { battle: BattleState; e: Entity; name: string }) {
  const row = frameRows[e.row]!
  const value = (p: string) => Number(read(engine, battle, space, e.id, p))
  return (
    <div className={`row slice-frame side-${String(e.values.side)}`} aria-label={name}>
      <strong>{name}{!e.inPlay && ' · wrecked'}</strong>
      <span>Flux {value('flux')} / {value('containment')} · Hull {value('hull')} / {String(row.hull)} · Guard {value('guard')} · Armor {value('armor')}</span>
      <span className="muted">
        {(row.weapons as string[]).map((w) => String(weaponRows[w]!.name)).join(', ')}
        {e.conditions.length > 0 && ` · ${e.conditions.map((c) => CONDITION_LABEL[c.name] ?? c.name).join(', ')}`}
      </span>
    </div>
  )
}

function MapView({ battle, name, reach, targets, dest, onHex }: {
  battle: BattleState
  name: (id: string) => string
  reach: Record<number, number> | null
  targets: Set<string>
  dest: number | null
  onHex: (hex: number) => void
}) {
  const g = duel.map
  const { width, height } = gridPixels(g, SIZE)
  const hexes = Array.from({ length: g.width * g.height }, (_, i) => i)
  const props = (i: number) => (g.hexes as Record<string, Record<string, boolean>>)[i] ?? {}
  return (
    <svg className="slice-map" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Battle map">
      {hexes.map((i) => {
        const { x, y } = hexCenter(g, i, SIZE)
        const p = props(i)
        const kind = p.impassable ? 'impassable' : p['blocks-sight'] ? 'smoke' : p.cover ? 'cover' : p.difficult ? 'difficult' : 'open'
        const reachable = reach !== null && i in reach
        return (
          <polygon key={i} points={hexCorners(x, y, SIZE - 1).map((c) => c.join(',')).join(' ')}
            className={`hex ${kind}${reachable ? ' reach' : ''}${dest === i ? ' dest' : ''}`}
            onClick={() => onHex(i)} />
        )
      })}
      {Object.keys(g.edges).map((e) => {
        const [[x1, y1], [x2, y2]] = edgeSegment(g, Number(e), SIZE)
        return <line key={e} x1={x1} y1={y1} x2={x2} y2={y2} className="wall" />
      })}
      {battle.entities.filter((e) => e.inPlay).map((e) => {
        const { x, y } = hexCenter(g, e.at, SIZE)
        const angle = ((-90 + 60 * e.facing) * Math.PI) / 180
        return (
          <g key={e.id} className={`frame side-${String(e.values.side)}${targets.has(e.id) ? ' target' : ''}${battle.turn.active === e.id ? ' active' : ''}`}
            role="button" aria-label={`${name(e.id)}, facing ${DIRECTIONS[e.facing]!.toUpperCase()}`} onClick={() => onHex(e.at)}>
            <circle cx={x} cy={y} r={SIZE * 0.55} />
            <line x1={x} y1={y} x2={x + Math.cos(angle) * SIZE * 0.85} y2={y + Math.sin(angle) * SIZE * 0.85} />
          </g>
        )
      })}
    </svg>
  )
}

/** One log entry in words, or null for bookkeeping nobody needs to read. */
function describe(entry: LogEntry, name: (id: string) => string): string | null {
  switch (entry.kind) {
    case 'round': return `Round ${entry.round}: ${sideName(entry.first!)} goes first (lowest Flux).`
    // Card turns (`card-hands`), which this GameSet doesn't play.
    case 'draw': case 'card': case 'passed': case 'combo': case 'undone': case 'raised': return null
    case 'turn': return `${name(entry.entity)} activates.`
    case 'roll':
      if (entry.check === 'pull') return `${name(entry.entity)} rolls ${entry.dice.join(', ')}.`
      if (entry.check === 'attack') {
        const result = entry.margin! >= 5 ? 'a Jolt' : entry.margin! >= 0 ? 'a hit' : 'a miss'
        return `${name(entry.entity)} attacks: d10 ${entry.dice[0]} ${entry.add >= 0 ? '+' : '−'} ${Math.abs(entry.add)} = ${entry.total} vs Guard ${entry.against}: ${result}.`
      }
      return `${name(entry.entity)} makes a Break check: d6 ${entry.dice[0]} + ${entry.add} over = ${entry.total}.`
    case 'change':
      if (entry.property === 'dice') return null
      return `${name(entry.entity)}: ${entry.property === 'flux' ? 'Flux' : entry.property === 'hull' ? 'Hull' : entry.property} ${String(entry.from)} → ${String(entry.to)}.`
    case 'condition': return `${name(entry.entity)} ${entry.applied ? 'is' : 'is no longer'} ${(CONDITION_LABEL[entry.name] ?? entry.name).toLowerCase()}.`
    case 'note': return entry.text
    case 'pick': return `${name(entry.entity)}: ${OUTCOME_LABEL[entry.outcome] ?? entry.outcome}`
    case 'action': return `${name(entry.entity)} spends a ${entry.die} on ${ACTION_LABEL[entry.action] ?? entry.action}${entry.row ? ` (${String(weaponRows[entry.row]!.name)})` : ''}${entry.target ? ` at ${name(entry.target)}` : ''}.`
    case 'move': return `${name(entry.entity)} drives to a new hex, facing ${FACING_LABEL[entry.facing ?? 0]}.`
    case 'removed': return `${name(entry.entity)} is wrecked.`
    case 'returned': return `${name(entry.entity)} is back in the fight.`
    case 'pass': return `${sideName(entry.side)} passes.`
    case 'over': return entry.winner ? `${sideName(entry.winner)} wins the battle.` : 'The battle ends in a draw.'
  }
}
