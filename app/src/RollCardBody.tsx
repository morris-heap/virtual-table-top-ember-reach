// A roll wherever one shows (VTTER-228, VTTER-333): on the stage, in the table log, in a fight and on the sheet. The result's
// word comes first and largest, then what came of it, what was rolled, the total and, last and small, the dice. The API
// sends only what this member may know, and every word is the GameSet's.
import { useState } from 'react'
import DieIcon from './dice/DieIcon.tsx'
import { loadStyles } from './dice/styles.ts'
import { styleFor } from './engine/diceStyle.ts'
import { type CardDice, type RollCardView, type Sum, workOut } from './engine/rollCard.ts'
import { kindOf } from './engine/sharedDice.ts'

export default function RollCardBody({ roll }: { roll: RollCardView }) {
  const results = roll.results ?? []
  const word = results.some(r => r.degree)
  // Only the first die is the one whose face can count by itself.
  const one = (dice: CardDice[], natural?: number) => dice.map((d, i) => <Dice key={i} dice={d} first={i === 0} natural={i === 0 ? natural : undefined} />)
  return (
    <>
      {results.map((r, i) => (
        <div key={i} className={`roll-card-result tone-${r.tone ?? 'none'}`}>
          {r.degree && <p className="roll-card-word">{r.degree}</p>}
          {r.text && <p>{r.text}</p>}
          {r.sums?.map((s, j) => <SumLine key={j} sum={s} />)}
          {r.only === 'all' && <p className="muted">Only you see this result</p>}
        </div>
      ))}
      <p className="roll-card-head"><b>{roll.who}</b> <span className="muted">{roll.what || 'Free roll'}</span></p>
      <p>
        <b className={word ? undefined : 'roll-card-total'}><span className="muted">Total</span> {roll.total}</b>
        {results.map((r, i) => r.target && (
          <span key={i} className="muted"> against {r.target.name} {r.target.value}{r.only === 'target' && ' (only you see this number)'}{r.label && `: ${r.label}`}</span>
        ))}
      </p>
      <p className="roll-card-dice">
        {one(roll.dice, roll.natural)}
        {roll.added.map((a, i) => <span key={i}>{a.value < 0 ? '−' : '+'} {Math.abs(a.value)} {a.label}</span>)}
      </p>
      {roll.more && <p className="roll-card-dice"><span>Also rolled</span>{one(roll.more)}</p>}
      {roll.natural !== undefined && !word && <p className="chip-tag">Natural {roll.natural}</p>}
    </>
  )
}

/** How a number adds up, in the order it was worked out: "Damage (5 + 7 Strong success + 4 Might) × 2 critical = 32". */
function SumLine({ sum }: { sum: Sum }) {
  // Everything before a × or ÷ counts, so more than one thing added since the last of them goes in brackets.
  const closes = sum.parts.map((p, i) => {
    const last = sum.parts.slice(0, i).findLastIndex(q => q.op !== 'add')
    const added = i - last - 1
    return p.op !== 'add' && (last < 0 ? added > 1 : added > 0)
  })
  const { rounded } = workOut(sum.parts)
  return (
    <p className="roll-card-dice roll-card-sum">
      <span>{sum.name}</span>
      {'('.repeat(closes.filter(Boolean).length)}
      {sum.parts.map((p, i) => {
        const less = p.op === 'add' && p.value < 0
        const sign = p.op === 'times' ? '×' : p.op === 'divide' ? '÷' : less ? '−' : i ? '+' : ''
        return (
          <span key={i} className="roll-card-dice">
            {closes[i] && ')'}{sign && <span>{sign}</span>}
            {p.dice ? <Dice dice={p.dice} first /> : <b>{Math.abs(p.value)}</b>}
            {p.label && <span>{p.label}</span>}
          </span>
        )
      })}
      <b>= {sum.total}</b>{rounded && <span>rounded down</span>}
    </p>
  )
}

function Dice({ dice: d, first, natural }: { dice: CardDice; first: boolean; natural?: number }) {
  const [styles] = useState(loadStyles)
  const kind = kindOf(d.sides)
  return (
    <span className="roll-card-dice">
      {(!first || d.minus) && <span aria-label={d.minus ? 'minus' : 'plus'}>{d.minus ? '−' : '+'}</span>}
      {d.faces.map((face, n) => {
        const counts = n === 0 && natural === face
        return (
          <span key={n} className={counts ? 'stage-roll-die natural' : 'stage-roll-die'} role="img" aria-label={`d${d.sides}: ${face}${counts ? ', natural' : ''}`}>
            {kind ? <DieIcon kind={kind} style={styleFor(styles, kind)} face={face} size={22} /> : <span className="dice-chip">{face}</span>}
          </span>
        )
      })}
      {d.name && <span>{d.name}</span>}
    </span>
  )
}
