// The Quick picks tab (VTTER-300): settle something without dice. It works on this device only, and changes no character
// or Game. The rules are in engine/quickPicks.ts. A result is fixed at once and the page says it to a screen reader; the
// animations are only CSS (index.css), which hides it from sight until they end.
import { useState, type CSSProperties } from 'react'
import { CardFace } from './Card.tsx'
import { Choice, OwnList } from './QuickOwn.tsx'
import { Roulette, Spinner } from './QuickWheel.tsx'
import Stepper from './Stepper.tsx'
import {
  BEATS, DECK_KINDS, drawCards, drawStraws, HANDS, judge, MAX_OWN, MAX_PEOPLE, MIN_PEOPLE, newDeck, PLAIN_DECK, readList,
  throwHand, tossCoin, type CoinSide, type DeckKind, type HandSign, type Outcome, type QuickCard,
} from './engine/quickPicks.ts'
import { useSavedText } from './useSavedText.ts'

/** When a thing starts to move, and when its result shows. */
const after = (ms: number) => ({ '--after': `${ms}ms` }) as CSSProperties

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1)

function CoinToss() {
  const [last, setLast] = useState<CoinSide | null>(null)
  const [count, setCount] = useState({ heads: 0, tails: 0 })
  const tosses = count.heads + count.tails

  function toss() {
    const side = tossCoin()
    setLast(side)
    setCount(c => ({ ...c, [side]: c[side] + 1 }))
  }

  return (
    <section className="panel" aria-label="Coin toss">
      <h2>Coin toss</h2>
      <div className="qp-result" role="status" aria-label="Coin result">
        {/* The key makes each toss a new coin, so it spins again when it lands the same way up. */}
        {last
          ? <><span key={tosses} className="coin" aria-hidden="true">
            <span className={`coin-turn ${last}`}><span className="coin-face heads">H</span><span className="coin-face tails">T</span></span>
          </span>
            <div key={`say-${tosses}`} className="qp-reveal" style={after(1100)}><b className="qp-say">{capital(last)}</b><p className="muted">Heads {count.heads} · Tails {count.tails}</p></div></>
          : <p className="muted">Call it, then toss.</p>}
      </div>
      <button type="button" className="roll" onClick={toss}>Toss the coin</button>
    </section>
  )
}

const SIGNS: Record<HandSign, string> = { rock: '✊', paper: '✋', scissors: '✌️' }
const SAY: Record<Outcome, string> = { win: 'You win', lose: 'You lose', draw: 'A draw' }

function RockPaperScissors() {
  const [round, setRound] = useState<{ mine: HandSign; theirs: HandSign; outcome: Outcome } | null>(null)
  const [score, setScore] = useState({ win: 0, lose: 0, draw: 0 })
  const rounds = score.win + score.lose + score.draw

  function play(mine: HandSign) {
    const theirs = throwHand()
    const outcome = judge(mine, theirs)
    setRound({ mine, theirs, outcome })
    setScore(s => ({ ...s, [outcome]: s[outcome] + 1 }))
  }

  return (
    <section className="panel" aria-label="Rock paper scissors">
      <h2>Rock paper scissors</h2>
      <div className="qp-result" role="status" aria-label="Hands result">
        {round
          ? <><span key={rounds} className="qp-hands" aria-hidden="true">
            {[round.mine, round.theirs].map((hand, i) => (
              <span key={i} className="qp-hand"><span className="qp-fist">{SIGNS.rock}</span><span className="qp-reveal" style={after(1000)}>{SIGNS[hand]}</span></span>
            ))}
          </span>
            <div key={`say-${rounds}`} className="qp-reveal" style={after(1100)}>
              <b className="qp-say">{SAY[round.outcome]}</b>
              <p>You threw {round.mine}, the app threw {round.theirs}.
                {round.outcome !== 'draw' && ` ${BEATS[round.outcome === 'win' ? round.mine : round.theirs].how}.`}</p>
              <p className="muted">Won {score.win} · Lost {score.lose} · Drawn {score.draw}</p>
            </div></>
          : <p className="muted">Pick a hand. The app throws one at random.</p>}
      </div>
      <div className="qp-throws" role="group" aria-label="Your hand">
        {HANDS.map(hand => (
          <button key={hand} type="button" className="btn" onClick={() => play(hand)}><span aria-hidden="true">{SIGNS[hand]}</span> {capital(hand)}</button>
        ))}
      </div>
    </section>
  )
}

/** Between one straw being pulled and the next. */
const PULL_MS = 150

function Straws() {
  // Every name typed is kept, so lowering the count and raising it again loses none.
  const [names, setNames] = useState<string[]>(() => Array<string>(MAX_PEOPLE).fill(''))
  const [people, setPeople] = useState(4)
  const [short, setShort] = useState(1)
  const [straws, setStraws] = useState<boolean[] | null>(null)
  const [draws, setDraws] = useState(0)
  const nameOf = (i: number) => names[i]!.trim() || `Person ${i + 1}`
  const picked = straws?.flatMap((s, i) => (s ? [nameOf(i)] : [])) ?? []

  function changePeople(n: number) {
    setPeople(n)
    setShort(s => Math.min(s, n - 1))
    setStraws(null)
  }

  return (
    <section className="panel" aria-label="Straws or lots">
      <h2>Straws or lots</h2>
      <div className="grid">
        <Stepper label="People" value={people} min={MIN_PEOPLE} max={MAX_PEOPLE} onChange={changePeople} />
        <Stepper label="Short straws" value={short} min={1} max={people - 1} onChange={n => { setShort(n); setStraws(null) }} />
      </div>
      <ul className="straws">
        {names.slice(0, people).map((name, i) => (
          <li key={i} className={straws?.[i] ? 'short' : undefined} style={after(i * PULL_MS)}>
            <input value={name} maxLength={40} placeholder={`Person ${i + 1}`} aria-label={`Name of person ${i + 1}`}
              onChange={e => setNames(all => all.map((n, at) => (at === i ? e.target.value : n)))} />
            <span className="straw-slot" aria-hidden="true">{straws && <span key={draws} className="straw" />}</span>
          </li>
        ))}
      </ul>
      <div className="qp-result" role="status" aria-label="Straws result">
        {straws
          ? <div key={draws} className="qp-reveal" style={after(people * PULL_MS + 400)}><b className="qp-say">{picked.join(', ')}</b><p className="muted">drew {picked.length === 1 ? 'the short straw' : 'the short straws'}.</p></div>
          : <p className="muted">Names are optional. Everyone is as likely to draw short.</p>}
      </div>
      <button type="button" className="roll" onClick={() => { setStraws(drawStraws(people, short)); setDraws(d => d + 1) }}>Draw straws</button>
    </section>
  )
}

const MAX_DRAW = 10
/** Between one card being dealt and the next. */
const DEAL_MS = 180
const DECKS: Record<DeckKind, string> = { 52: '52 cards', 54: '54, with jokers', own: 'Your own' }

function Cards() {
  const [text, setText] = useSavedText('quick.deck')
  const [kind, setKind] = useState<DeckKind>('52')
  const [deck, setDeck] = useState(() => newDeck('52'))
  const [count, setCount] = useState(1)
  const [drawn, setDrawn] = useState<QuickCard[]>([])
  const unwritten = kind === 'own' && readList(text).length === 0

  function shuffle(next: DeckKind, list = text) {
    setKind(next)
    setDeck(newDeck(next, readList(list)))
    setDrawn([])
  }
  function draw() {
    const next = drawCards(deck, count)
    setDrawn(next.drawn)
    setDeck(next.deck)
  }

  return (
    <section className="panel" aria-label="Draw cards">
      <h2>Draw cards</h2>
      <Choice label="Deck" options={DECK_KINDS} names={DECKS} value={kind} onPick={k => shuffle(k)} />
      {kind === 'own' && (
        <OwnList label="Your cards, one per line" hint={`Up to ${MAX_OWN}. Repeat a line for more copies of a card. Saved on this device only.`}
          value={text} onChange={v => { setText(v); shuffle('own', v) }} />
      )}
      <div className="qp-result" role="status" aria-label="Cards result">
        <div>
          {drawn.length > 0 && <>
            <div className="qp-cards">
              {drawn.map((card, i) => (
                <span key={card.id} className="dealt" style={after(i * DEAL_MS)} aria-hidden="true">
                  <span className="dealt-front">
                    {card.own ? <span className="card own">{card.name}</span> : <CardFace labels={PLAIN_DECK} card={card.id} />}
                  </span>
                  <span className="dealt-back"><CardFace labels={PLAIN_DECK} card={null} /></span>
                </span>
              ))}
            </div>
            <p key={deck.length} className="qp-reveal" style={after(drawn.length * DEAL_MS + 500)}><b>{drawn.map(card => card.name).join(', ')}</b></p>
          </>}
          <p className="muted">
            {unwritten ? 'Write some cards to draw from.'
              : deck.length === 0 ? 'The deck is empty. Shuffle to draw again.'
                : `${deck.length} ${deck.length === 1 ? 'card' : 'cards'} left. Drawn cards stay out until you shuffle.`}
          </p>
        </div>
      </div>
      <div className="grid">
        <Stepper label="Cards to draw" value={count} min={1} max={MAX_DRAW} onChange={setCount} />
        <button type="button" className="btn qp-shuffle" disabled={unwritten} onClick={() => shuffle(kind)}>Shuffle</button>
      </div>
      <button type="button" className="roll" disabled={deck.length === 0} onClick={draw}>{count === 1 ? 'Draw a card' : `Draw ${count} cards`}</button>
    </section>
  )
}

export default function QuickPicks() {
  return (
    <div className="quick-picks">
      <CoinToss />
      <RockPaperScissors />
      <Straws />
      <Cards />
      <Roulette />
      <Spinner />
    </div>
  )
}
