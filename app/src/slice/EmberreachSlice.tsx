// The Emberreach slice (VTTER-155): the Pocketwarden boss fight on one device, every rule run by the table engine from
// Emberreach's GameSet. Whoever holds the device runs the table: it sees every hand, and picks what zones would decide.
// No accounts, nothing saved.

import { useState } from 'react'
import type { Auth } from '../auth/useAuth.ts'
import { act, endLimit, offers, read, resume, setCondition, setValue, type Offer } from '../engine/gameset/battle.ts'
import {
  beginBonus, beginMember, cardView, drawHand, endMember, endRound, extraTurn, finishCard, holdCard, isJoker, pairs,
  passCard, playable, playCard, playCombo, useJoker as playJoker,
} from '../engine/gameset/cards.ts'
import type { Answer, BattleState, Entity, LogEntry, Outcome, Question, Rng } from '../engine/gameset/types.ts'
import { noteText } from '../engine/gameset/rollCards.ts'
import Shell from '../Shell.tsx'
import { CHIPS, emberreach as engine, gameNumber, NAMES, newFight, PREGENS, SIDES, space, type Setup } from './emberreach.ts'

/** A fresh random number from the browser's crypto source. */
const cryptoRng: Rng = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32

type Work = (rng: Rng, answers: Answer[]) => Outcome
interface Waiting { work: Work; question: Question; draws: number[]; answers: Answer[] }

const SUITS: Record<string, string> = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' }
const cardName = (card: string | null) => {
  if (card === null) return 'extra turn'
  if (isJoker(card)) return 'Joker'
  const [rank, suit] = card.split(':')
  return `${rank}${SUITS[suit!] ?? suit}`
}
const words = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replace(/-/g, ' ')
const name = (id: string) => NAMES[id] ?? id
const who = (ids: string[]) => ids.map(name).join(', ')
const bossTurn = engine.cards!.hands!.find((rule) => rule.extraTurn)!.extraTurn!
const conditions = Object.keys(engine.conditions).filter((c) => !c.startsWith('combo-') && !c.startsWith('joker-')).sort()

export default function EmberreachSlice({ auth, rng = cryptoRng }: { auth: Auth; rng?: Rng }) {
  const [battle, setBattle] = useState<BattleState | null>(null)

  return (
    <Shell auth={auth} wide gameSet="emberreach">
      <header>
        <p className="eyebrow">Emberreach · a slice</p>
        <h1>The Pocketwarden</h1>
        <p className="sub">The boss fight, every rule run from Emberreach's GameSet tables. One device runs the table, and nothing is saved.</p>
      </header>
      {battle
        ? <Fight battle={battle} setBattle={setBattle} rng={rng} />
        : <Muster onStart={(setup) => setBattle(newFight(setup, rng))} />}
    </Shell>
  )
}

function Muster({ onStart }: { onStart: (setup: Setup) => void }) {
  const [setup, setSetup] = useState<Setup>({ characters: PREGENS.slice(0, 4).map((p) => p.id), gmStyle: 'storyteller', grubbin: false, mistmimic: false })
  const toggle = (id: string) => setSetup((s) => ({ ...s, characters: s.characters.includes(id) ? s.characters.filter((h) => h !== id) : [...s.characters, id] }))
  return (
    <section className="panel" aria-label="Muster">
      <h2>Who is at the table?</h2>
      <div className="chips" role="group" aria-label="Characters">
        {PREGENS.map((p) => (
          <label key={p.id} className="check"><input type="checkbox" checked={setup.characters.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name} ({p.calling})</label>
        ))}
      </div>
      <label className="field">
        <span>GM style</span>
        <select value={setup.gmStyle} onChange={(e) => setSetup({ ...setup, gmStyle: e.target.value as Setup['gmStyle'] })}>
          <option value="storyteller">Storyteller: characters dodge</option>
          <option value="dice">Dice-rolling: the GM rolls</option>
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={setup.grubbin} onChange={(e) => setSetup({ ...setup, grubbin: e.target.checked })} /> A Grubbin ally, at the first character's side</label>
      <label className="check"><input type="checkbox" checked={setup.mistmimic} onChange={(e) => setSetup({ ...setup, mistmimic: e.target.checked })} /> The Mistmimic came back</label>
      <button type="button" className="btn" disabled={!setup.characters.length} onClick={() => onStart(setup)}>Start the fight</button>
    </section>
  )
}

function Fight({ battle, setBattle, rng }: { battle: BattleState; setBattle: (b: BattleState | null) => void; rng: Rng }) {
  const [waiting, setWaiting] = useState<Waiting | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [other, setOther] = useState('')
  const cards = battle.cards!
  const view = cardView(engine, battle, 'all')
  const play = cards.plays.at(-1)
  const active = battle.turn.active
  const busy = waiting !== null || battle.over !== null
  const present = (id: string) => battle.entities.some((e) => e.id === id && e.inPlay)
  const inPlay = battle.entities.filter((e) => e.inPlay)
  const drawn = view.hands.every((h) => h.drawn || !h.members.some(present))
  const roundOver = !play && drawn && view.hands.every((h) => !h.cards.length || !h.members.some(present))

  /** Runs a step that asks nobody anything. */
  function step(work: () => BattleState) {
    setError(null)
    try {
      setBattle(work())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  /** Runs a request that may stop for an answer, and keeps what it needs to go on from there. */
  function ask(work: Work, answers: Answer[] = [], draws: number[] = []) {
    setError(null)
    try {
      // Every draw is kept, so the request replays exactly once it is answered.
      const out = work(resume(rng, draws), answers)
      if (out.pending) setWaiting({ work, question: out.pending, draws: out.draws, answers })
      else {
        setWaiting(null)
        setBattle(out.state)
      }
    } catch (e) {
      setWaiting(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const answer = (value: Answer) => waiting && ask(waiting.work, [...waiting.answers, value], waiting.draws)
  const take = (entity: string, offer: Offer, targets: string[]) =>
    ask((r, a) => act(engine, battle, space, { entity, action: offer.action, target: targets[0], targets }, r, a))
  const offeredTo = (id: string, anyTime: boolean) => (busy ? []
    : offers(engine, battle, space, id).filter((o) => (engine.actions[o.action]!.timing === 'any-time') === anyTime))

  /** Who acts on a card is the engine's own choice, with any ally of theirs who has yet to act this round. */
  const playThe = (key: string, card: string) => step(() => {
    const hand = cards.hands[key]!
    const holders = hand.members.filter(present)
    const allies = inPlay.filter((e) => holders.includes(String(e.values.leader ?? '')) && !hand.acted.includes(e.id)).map((e) => e.id)
    return playCard(engine, battle, space, { hand: key, card, members: allies.length ? [...holders, ...allies] : undefined })
  })

  return (
    <>
      <div className="slice">
        <section className="panel" aria-label="Turn">
          {battle.over
            ? <>
                <h2>{battle.over.winner === SIDES[0] ? 'The characters win' : battle.over.winner ? 'The Pocketwarden wins' : 'Nobody is left standing'}</h2>
                <button type="button" className="btn" onClick={() => setBattle(null)}>New fight</button>
              </>
            : <h2>Round {battle.turn.round} · Dread: {CHIPS.map((c) => `${gameNumber(battle, c.pot)} ${c.colour}`).join(', ')}</h2>}
          {error && <p className="notice error" role="alert">{error}</p>}

          {waiting && (
            <div className="slice-step">
              <p><strong>{name(waiting.question.entity)}</strong>: {words('as' in waiting.question ? waiting.question.as : 'choose')}?</p>
              <div className="chips" role="group" aria-label="Answer">
                {waiting.question.kind === 'option' && waiting.question.options.map((o) => (
                  <button key={o} type="button" className="chip" onClick={() => answer(o)}>{words(o)}</button>
                ))}
                {waiting.question.kind === 'number' && Array.from({ length: waiting.question.max - waiting.question.min + 1 },
                  (_, i) => (waiting.question as { min: number }).min + i).map((n) => (
                  <button key={n} type="button" className="chip" onClick={() => answer(n)}>{n}</button>
                ))}
              </div>
              <button type="button" className="btn" onClick={() => setWaiting(null)}>Cancel</button>
            </div>
          )}

          {!busy && !drawn && (
            <button type="button" className="btn" onClick={() => step(() => view.hands.reduce(
              (state, h) => (h.drawn || !h.members.some(present) ? state : drawHand(engine, state, space, h.key, rng)), battle))}>
              Draw hands
            </button>
          )}

          {!busy && !active && drawn && (
            <div className="slice-step">
              {playable(engine, battle, space).map((p) => (
                <button key={`${p.hand}-${p.card}`} type="button" className="btn" onClick={() => playThe(p.hand, p.card)}>
                  {p.sleeved ? 'Interrupt with' : 'Play'} {cardName(p.card)} ({who(cards.hands[p.hand]!.members)})
                </button>
              ))}
              {pairs(engine, battle, space, 'all').filter((p) => p.playable).map((p) => {
                const [a, b] = p.cards
                const partner = b.members.find((m) => m !== a.members[0]) ?? b.members[0]!
                return (
                  <button key={`${a.card}-${b.card}`} type="button" className="btn" onClick={() => step(() => playCombo(engine, battle, space,
                    { cards: [{ hand: a.hand, card: a.card, member: a.members[0]! }, { hand: b.hand, card: b.card, member: partner }] }))}>
                    Combo {cardName(a.card)} {name(a.members[0]!)} + {cardName(b.card)} {name(partner)}
                  </button>
                )
              })}
              {play && play.waiting.filter(present).map((id) => (
                <button key={id} type="button" className="btn" onClick={() => ask((r, a) => beginMember(engine, battle, space, id, r, a))}>
                  Start {name(id)}'s turn
                </button>
              ))}
              {play?.bonus && cards.hands[play.hand]!.members.filter(present).map((id) => (
                <button key={`bonus-${id}`} type="button" className="btn" onClick={() => step(() => beginBonus(engine, battle, space, id))}>
                  Bonus attack: {name(id)}
                </button>
              ))}
              {play && !play.waiting.some(present) && (
                <button type="button" className="btn" onClick={() => step(() => finishCard(engine, battle, space))}>Finish the card</button>
              )}
              {roundOver && view.hands.filter((h) => !cards.hands[h.key]!.extraUsed && h.members.includes('pocketwarden') && present('pocketwarden')).map((h) => (
                <button key={h.key} type="button" className="btn" onClick={() => step(() => extraTurn(engine, battle, space, h.key))}>
                  Buy a Boss turn ({bossTurn.cost} {CHIPS.find((c) => c.pot === bossTurn.property)?.colour} chip)
                </button>
              ))}
              {roundOver && (
                <button type="button" className="btn" onClick={() => step(() => endRound(engine, battle, space, rng))}>End the round</button>
              )}
            </div>
          )}

          {!busy && active && (
            <div className="slice-step">
              <p><strong>{name(active)}'s turn</strong></p>
              <Actions entity={active} offers={offeredTo(active, false)} take={take} label="Actions" />
              <button type="button" className="btn" onClick={() => step(() => endMember(engine, battle, space, rng))}>End the turn</button>
            </div>
          )}

          {!battle.over && (
            <div className="slice-step">
              <h3>Hands</h3>
              <ul className="slice-log" aria-label="Hands">
                {view.hands.map((h) => (
                  <li key={h.key}>
                    {who(h.members)}: {h.cards.length ? h.cards.map(cardName).join(' ') : 'no cards'}
                    {h.sleeved.length > 0 && ` · sleeve ${h.sleeved.map(cardName).join(' ')}`}
                    {!busy && cards.hands[h.key]!.cards.map((c) => (
                      <span key={c}>
                        {' '}
                        <button type="button" className="chip" onClick={() => step(() => holdCard(engine, battle, space, h.key, c, cards.hands[h.key]!.sleeved[0]))}>
                          Hold {cardName(c)}
                        </button>
                        {h.side === SIDES[0] && view.hands.filter((t) => t.side === h.side && t.key !== h.key).map((t) => (
                          <button key={t.key} type="button" className="chip" onClick={() => step(() => passCard(engine, battle, space, h.key, c, t.key))}>
                            Pass {cardName(c)} to {who(t.members)}
                          </button>
                        ))}
                      </span>
                    ))}
                    {!busy && cards.hands[h.key]!.jokers > 0 && inPlay.filter((e) => e.values.side === SIDES[0]).map((e) => (
                      <button key={e.id} type="button" className="chip" onClick={() => step(() => playJoker(engine, battle, space, h.key, e.id, rng))}>
                        Joker on {name(e.id)}
                      </button>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="panel" aria-label="Table">
          <div className="slice-frames">
            {battle.entities.map((e) => <Fighter key={e.id} battle={battle} e={e} />)}
          </div>

          {!battle.over && (
            <div className="slice-step">
              <h3>Any time, and by hand</h3>
              <label className="field">
                <span>Who</span>
                <select value={other} onChange={(event) => setOther(event.target.value)}>
                  <option value="">Choose</option>
                  {inPlay.map((e) => <option key={e.id} value={e.id}>{name(e.id)}</option>)}
                </select>
              </label>
              {!busy && present(other) && (
                <>
                  <Actions entity={other} offers={offeredTo(other, true)} take={take} label="Any-time actions" />
                  <label className="field">
                    <span>Set or clear a condition</span>
                    <select value="" onChange={(event) => {
                      const condition = event.target.value
                      const on = !battle.entities.find((e) => e.id === other)!.conditions.some((c) => c.name === condition)
                      ask((r, a) => setCondition(engine, battle, space, other, condition, on, r, a))
                    }}>
                      <option value="">Choose</option>
                      {conditions.map((c) => <option key={c} value={c}>{words(c)}</option>)}
                    </select>
                  </label>
                </>
              )}
              <div className="chips" role="group" aria-label="The scene">
                {([['heartOut', 'The heart is out'], ['oswinNear', 'Oswin is in Reach']] as const).map(([flag, label]) => (
                  <label key={flag} className="check">
                    <input type="checkbox" checked={battle.game[flag] === true} disabled={busy}
                      onChange={(event) => ask((r, a) => setValue(engine, battle, space, null, flag, event.target.checked, r, a))} />
                    {' '}{label}
                  </label>
                ))}
                <button type="button" className="btn" disabled={busy} onClick={() => step(() => endLimit(battle, 'scene'))}>End the scene</button>
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="panel" aria-label="Log">
        <h2>Log</h2>
        <ol className="slice-log">
          {battle.log.slice().reverse().map((entry, i) => {
            const text = describe(entry)
            return text ? <li key={battle.log.length - i}>{text}</li> : null
          })}
        </ol>
      </section>
    </>
  )
}

/** The buttons of what an Entity can do, then who it is aimed at. */
function Actions({ entity, offers: list, take, label }: {
  entity: string; offers: Offer[]; take: (entity: string, offer: Offer, targets: string[]) => void; label: string
}) {
  const [aim, setAim] = useState<{ entity: string; action: string } | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const offer = aim?.entity === entity ? list.find((o) => o.action === aim.action) : undefined
  const many = offer ? engine.actions[offer.action]!.many !== undefined : false
  const done = (o: Offer, targets: string[]) => {
    setAim(null)
    setPicked([])
    take(entity, o, targets)
  }
  return (
    <>
      <div className="chips" role="group" aria-label={label}>
        {list.map((o) => (
          <button key={o.action} type="button" className={`chip${offer === o ? ' active' : ''}`}
            onClick={() => {
              if (!o.targets) return done(o, [])
              setAim({ entity, action: o.action })
              setPicked([])
            }}>
            {words(o.action)}
          </button>
        ))}
      </div>
      {offer?.targets && (
        <div className="chips" role="group" aria-label="Target">
          {offer.targets.map((t) => (
            <button key={t} type="button" className={`chip${picked.includes(t) ? ' active' : ''}`} aria-pressed={picked.includes(t)}
              onClick={() => (many ? setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t])) : done(offer, [t]))}>
              {name(t)}
            </button>
          ))}
          {many && <button type="button" className="btn" disabled={!picked.length} onClick={() => done(offer, picked)}>Go</button>}
        </div>
      )}
    </>
  )
}

function Fighter({ battle, e }: { battle: BattleState; e: Entity }) {
  const value = (p: string) => read(engine, battle, space, e.id, p)
  const number = (p: string) => Number(value(p))
  const player = e.table === 'character'
  const wounds = player ? (value('wounds') as { attribute: string }[]) : []
  const mythic = player && number('mythic') ? `, ${number('mythic')} Mythic` : ''
  const chips = () => ` · Ember ${number('ember')} · Chips ${number('white')} white, ${number('red')} red, ${number('blue')} blue${mythic}`
  return (
    <div className={`row slice-frame side-${String(e.values.side)}`} role="group" aria-label={name(e.id)}>
      <strong>{name(e.id)}{!e.inPlay && ' · out'}</strong>
      <span>
        {player
          ? `Grit ${number('grit')} / ${number('maxGrit')}${value('ally') === true ? '' : chips()}`
          : `Grit ${number('grit')} · Defense ${number('defense')}${number('maxGrit') ? ` · Phase ${number('phase')}` : ''}`}
      </span>
      {wounds.length > 0 && <span>Wounds: {wounds.map((w) => words(w.attribute)).join(', ')}</span>}
      {e.conditions.length > 0 && <span className="muted">{e.conditions.map((c) => words(c.name)).join(', ')}</span>}
    </div>
  )
}

function describe(entry: LogEntry): string | null {
  switch (entry.kind) {
    case 'round': return `Round ${entry.round}`
    case 'draw': return `A hand draws ${entry.count}`
    case 'card': return `${cardName(entry.card)} is played${entry.sleeved ? ' from a sleeve' : ''}`
    case 'combo': return `Combo: ${who(entry.members)}`
    case 'passed': return `${cardName(entry.card)} is passed`
    case 'turn': return `${name(entry.entity)}'s turn`
    case 'roll': return `${name(entry.entity)} rolls ${entry.dice.join(', ')}${entry.against !== undefined ? `: ${entry.total} against ${entry.against}` : ''}`
    case 'change': return typeof entry.to === 'object' ? null : `${name(entry.entity)}: ${words(entry.property)} ${String(entry.to)}`
    case 'condition': return `${name(entry.entity)} ${entry.applied ? 'is' : 'is no longer'} ${words(entry.name)}`
    case 'note': return entry.text ? noteText(entry.text, name) : null
    case 'action': return `${name(entry.entity)}: ${words(entry.action)}${entry.target ? ` → ${name(entry.target)}` : ''}`
    case 'removed': return `${name(entry.entity)} is out of the fight`
    case 'returned': return `${name(entry.entity)} is back in the fight`
    case 'over': return 'The fight is over'
    default: return null
  }
}
