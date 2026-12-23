// What everyone at the table holds, to read (VTTER-264): a row for each person with their cards, their sleeve and their stacks of
// tokens. Beside the stage on a computer, and at the top of the Table panel on a small screen. The rows are engine/others.ts's,
// from what the API sent this member. A sleeved card is always drawn face down here, your own too.
import type { FightView } from './api/types.ts'
import { CardFace } from './Card.tsx'
import { shortCard } from './engine/cardFace.ts'
import type { HoldRow } from './engine/others.ts'
import { tint } from './tint.ts'

/** Shows or hides the rows, on this device alone. */
export function OthersToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" className="account-btn others-toggle" aria-pressed={on} onClick={() => onChange(!on)}>Others</button>
}

interface Props {
  rows: HoldRow[]
  fight?: FightView | null
  /** Open this character's sheet. */
  onOpen: (characterId: string) => void
}

export default function Others({ rows, fight, onOpen }: Props) {
  return (
    <ul className="others" aria-label="What everyone holds">
      {rows.map(r => (
        <li key={r.key} data-row={r.key} tabIndex={-1} aria-label={r.name}>
          <p className="others-who">
            {r.characterId !== undefined
              ? <button type="button" className="party-name" aria-label={`${r.name}, sheet`} onClick={() => onOpen(r.characterId!)}>{r.name}</button>
              : <b>{r.name}</b>}
            {(r.by || r.when) && <span className="muted">{[r.by, r.when].filter(Boolean).join(' · ')}</span>}
          </p>
          <div className="others-what">
            {r.hand && fight && <Cards hand={r.hand} fight={fight} />}
            {r.tokens && <Tokens {...r.tokens} />}
          </div>
        </li>
      ))}
    </ul>
  )
}

const faceDown = (n: number) => `${n} face-down ${n === 1 ? 'card' : 'cards'}`

/** The cards of a hand in words: those this member may read, then how many are face down. */
function inWords(cards: (string | null)[], labels: FightView['labels']): string {
  const down = cards.filter(c => c === null).length
  return [...cards.filter(c => c !== null).map(c => shortCard(labels, c)), ...(down ? [faceDown(down)] : [])].join(', ') || 'no cards'
}

function Cards({ hand, fight }: { hand: HoldRow['hand'] & object; fight: FightView }) {
  const { labels } = fight
  const sleeved = hand.sleeved.length
  return (
    <>
      <span className="others-cards">
        {hand.drawn
          ? <><span className="sr-only">Hand: {inWords(hand.cards, labels)}</span>{hand.cards.map((c, i) => <CardFace key={c ?? i} labels={labels} card={c} mini />)}{!hand.cards.length && <span className="muted" aria-hidden="true">No cards</span>}</>
          : <span className="muted">Still to draw</span>}
      </span>
      {(fight.sleeves > 0 || sleeved > 0) && (
        <span className="others-cards">
          <span className="muted" aria-hidden="true">Sleeve</span>
          <span className="sr-only">Sleeve: {sleeved ? faceDown(sleeved) : 'empty'}</span>
          {hand.sleeved.map((_, i) => <CardFace key={i} labels={labels} card={null} mini />)}
          {!sleeved && <span className="card mini none" aria-hidden="true" />}
        </span>
      )}
    </>
  )
}

function Tokens({ label, stacks, total, max }: HoldRow['tokens'] & object) {
  const some = stacks.filter(s => s.n > 0)
  return (
    <span className="others-tokens">
      <span className="muted">{label} {total}{max === null ? '' : ` / ${max}`}</span>
      {some.map(s => (
        <span key={s.id} className={`others-stack${s.tint ? '' : ' pot'}`} style={s.tint && tint(s)}>
          <span className="discs" aria-hidden="true"><i /></span>
          <span className="sr-only">{s.label}: </span>{s.n}
        </span>
      ))}
    </span>
  )
}
